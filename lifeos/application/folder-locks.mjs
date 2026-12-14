import { fail, only } from '../schema.mjs';
import {
  NOTE_SCOPE_FIELDS,
  pathWithin,
  noteScopeSource,
  validFolder,
  vaultScopeOf,
} from '../domain/journal.mjs';
import { scopePredicate } from '../domain/note-folders.mjs';
import { all, first, run } from '../persistence/d1.mjs';
import { digest } from '../persistence/identity.mjs';

const space = ({ type, ownerId }) => (ownerId ? type + ':' + ownerId : type);
const folder = "json_extract(f.data_json,'$.folder')";
const spaceSql =
  'CASE ' +
  NOTE_SCOPE_FIELDS.map(({ type, field, data }) => {
    const column = data ? "json_extract(f.data_json,'$." + field + "')" : 'f.' + field;
    return 'WHEN ' + column + " IS NOT NULL THEN '" + type + ":' || " + column;
  }).join(' ') +
  " ELSE 'journal' END";
const contains = (parent, child) => 'instr(' + child + "||'/'," + parent + "||'/')=1";
const overlaps = (path) => '(' + contains('l.path', path) + ' OR ' + contains(path, 'l.path') + ')';
const hidden = 'l.session_hash IS NOT ?';
const uuid = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);

// The browser stretches the password with a fresh salt. Only a second,
// domain-separated verifier is stored. Neither proof nor session is logged.
async function verifier(proof, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(proof), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bytes = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode('lifeos:verify:' + salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    key,
    256,
  );
  return digest([...new Uint8Array(bytes)]);
}

export async function folderAccess(db, request) {
  const key = request.headers.get('x-lifeos-session');
  const session = uuid(key) ? await digest(key) : '';
  function guard(record, previous) {
    const sql = [],
      bind = [];
    for (const item of [previous, record]) {
      const scope = vaultScopeOf(item);
      const path = item?.data?.folder;
      if (!scope || !path) continue;
      const moving =
        item === previous &&
        item.kind === 'NoteFolder' &&
        (record.archived_at || record.data.folder !== path);
      sql.push(
        ' AND NOT EXISTS (SELECT 1 FROM lifeos_folder_locks l WHERE l.scope=? AND (' +
          '(' +
          contains('l.path', '?') +
          ' AND ' +
          hidden +
          ')' +
          (moving ? ' OR ' + contains('?', 'l.path') : '') +
          '))',
      );
      bind.push(space(scope), path, session);
      if (moving) bind.push(path);
    }
    return { sql: sql.join(''), bind };
  }
  async function allowed(record) {
    const check = guard(record);
    return !check.sql || !!(await first(db, 'SELECT 1 WHERE 1' + check.sql, check.bind));
  }
  return {
    session,
    guard,
    allowed,
    list: {
      sql:
        "(f.kind NOT IN ('JournalEntry','NoteFolder') OR NOT EXISTS (SELECT 1 FROM lifeos_folder_locks l WHERE l.scope=" +
        spaceSql +
        ' AND ' +
        contains('l.path', folder) +
        ' AND ' +
        hidden +
        '))',
      bind: [session],
    },
    archiveFolder(scope, source) {
      return {
        sql: ' AND NOT EXISTS (SELECT 1 FROM lifeos_folder_locks l WHERE l.scope=? AND ' +
          overlaps('?') + ' AND ' + hidden + ')',
        bind: [space(scope), source, source, session],
      };
    },
    move(scope, source, destination) {
      return {
        sql:
          ' AND NOT EXISTS (SELECT 1 FROM lifeos_folder_locks l WHERE l.scope=? AND (' +
          contains('?', 'l.path') +
          ' OR ' +
          contains('?', 'l.path') +
          ' OR ((' +
          contains('l.path', '?') +
          ' OR ' +
          contains('l.path', '?') +
          ') AND ' +
          hidden +
          ')))',
        bind: [space(scope), source, destination, source, destination, session],
      };
    },
    async visibility(checkCurrent = false) {
      const locks = await all(db, 'SELECT scope,path FROM lifeos_folder_locks l WHERE ' + hidden, [
        session,
      ]);
      if (!locks.length) return () => true;
      const hiddenIds = new Set();
      if (checkCurrent) {
        const rows = await all(
          db,
          "SELECT f.id FROM lifeos_records f WHERE f.kind IN ('JournalEntry','NoteFolder') AND NOT " +
            this.list.sql,
          this.list.bind,
        );
        for (const row of rows) hiddenIds.add(row.id);
      }
      return (record) => {
        const scope = vaultScopeOf(record);
        return (
          !scope ||
          (!hiddenIds.has(record.id) &&
            !locks.some(
              (lock) => lock.scope === space(scope) && pathWithin(record.data.folder, lock.path),
            ))
        );
      };
    },
    async locks(args) {
      const rows = await all(
        db,
        `SELECT path,salt,session_hash, NOT EXISTS (
            SELECT 1 FROM lifeos_records f WHERE f.kind IN ('JournalEntry','NoteFolder')
            AND f.archived_at IS NULL AND ${spaceSql}=l.scope AND ${contains('l.path', folder)}
          ) AS archived FROM lifeos_folder_locks l WHERE scope=?`,
        [space({ type: args.note_scope, ownerId: args.note_owner_id })],
      );
      return rows.map(({ path, salt, session_hash, archived }) => ({
        ...(archived && {archived: true}),
        path,
        salt,
        locked: session_hash !== session,
      }));
    },
  };
}

export async function changeFolderLock(db, { session }, args) {
  only(args, ['action', 'note_scope', 'note_owner_id', 'path', 'salt', 'proof']);
  const { action, path, salt, proof } = args;
  const scope = { type: args.note_scope, ownerId: args.note_owner_id ?? null };
  try {
    noteScopeSource(scope.type, scope.ownerId);
  } catch {
    throw fail('INVALID_ARGUMENT', 'note_scope');
  }
  if (!validFolder(path) || !['set', 'lock', 'unlock', 'remove', 'change'].includes(action))
    throw fail('INVALID_ARGUMENT');
  const params = [space(scope), path];
  const success = { value: { changed: true } };
  if (action === 'lock' || action === 'remove') {
    const statement =
      action === 'lock'
        ? 'UPDATE lifeos_folder_locks SET session_hash=NULL'
        : 'DELETE FROM lifeos_folder_locks';
    if (
      !session ||
      !(await run(db, statement + ' WHERE scope=? AND path=? AND session_hash=?', [
        ...params,
        session,
      ]))
    )
      throw fail('ACCESS_DENIED');
    return success;
  }
  if (!uuid(salt) || typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof))
    throw fail('INVALID_ARGUMENT', 'proof');
  if (action === 'change') {
    // Replace the verifier and expire access in the same write, including
    // when the only remaining records under this path are archived.
    if (!session || !(await run(db,
      'UPDATE lifeos_folder_locks SET salt=?,verifier=?,session_hash=NULL,retry_at=0 WHERE scope=? AND path=? AND session_hash=? AND salt<>?',
      [salt, await verifier(proof, salt), ...params, session, salt],
    ))) throw fail('ACCESS_DENIED');
    return success;
  }
  if (action === 'set') {
    const predicate = scopePredicate(scope);
    const changed = await run(
      db,
      `INSERT INTO lifeos_folder_locks(scope,path,salt,verifier)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM lifeos_records f
      WHERE f.archived_at IS NULL AND f.kind IN ('NoteFolder','JournalEntry') AND ${predicate.sql}
      AND ${contains('?', folder)}) AND NOT EXISTS (SELECT 1 FROM lifeos_folder_locks l
      WHERE l.scope=? AND ${overlaps('?')})`,
      [...params, salt, await verifier(proof, salt), ...predicate.bind, path, ...params, path],
    );
    if (!changed) throw fail('INVALID_STATE', 'path');
    return success;
  }
  // Acquire the attempt slot atomically before doing any password work.
  const now = Date.now();
  if (
    !session ||
    !(await run(
      db,
      'UPDATE lifeos_folder_locks SET retry_at=? WHERE scope=? AND path=? AND salt=? AND retry_at<=?',
      [now + 2000, ...params, salt, now],
    ))
  )
    throw fail('INVALID_STATE', 'retry');
  const changed = await run(
    db,
    'UPDATE lifeos_folder_locks SET session_hash=?,retry_at=0 WHERE scope=? AND path=? AND salt=? AND verifier=?',
    [session, ...params, salt, await verifier(proof, salt)],
  );
  if (!changed) throw fail('INVALID_ARGUMENT', 'password');
  return success;
}
