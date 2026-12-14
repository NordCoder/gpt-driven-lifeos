import { fail, only, id, key, integer, bytes, MAX_PAGE_BYTES, validateData } from '../schema.mjs';
import { all, first, q } from '../persistence/d1.mjs';
import { columns, requireRecord, toRecord } from '../persistence/records.mjs';
import { digest, now } from '../persistence/identity.mjs';
import {
  MAX_FOLDER_MOVE_RECORDS,
  NOTE_SCOPE_FIELDS,
  noteScopeSource,
  validFolder,
  pathWithin,
  relocatedFolderPath,
} from '../domain/journal.mjs';
import { scopePredicate } from '../domain/note-folders.mjs';

async function groupReceipt(db, mutationKey, hash, requestId) {
  const prior = await first(
    db,
    'SELECT request_id,intent_hash,changes_json FROM lifeos_change_groups WHERE mutation_key=?',
    [mutationKey],
  );
  if (!prior) return null;
  if (prior.intent_hash !== hash) throw fail('IDEMPOTENCY_CONFLICT', 'mutation_key');
  const records = JSON.parse(prior.changes_json).map((change) => change.after);
  const replayed = prior.request_id !== requestId;
  return {
    value: { records, mutation_request_id: prior.request_id, replayed },
    target: records[0].id,
    replayed,
    committed: !replayed,
  };
}

function subtree(scope, path) {
  const predicate = scopePredicate(scope);
  const folder = "json_extract(f.data_json,'$.folder')";
  return {
    sql: "FROM lifeos_records f WHERE f.kind IN ('JournalEntry','NoteFolder') AND f.archived_at IS NULL AND " +
      predicate.sql + ' AND (' + folder + '=? OR substr(' + folder + ",1,length(?)+1)=?||'/')",
    bind: [...predicate.bind, path, path, path],
  };
}

function sameMember(row, member) {
  return row.id === member.id &&
    row.revision === member.expected_revision &&
    row.kind === member.kind &&
    row.data.folder === member.folder;
}

// Explicit web-only operation. No hidden merge or implicit partial move.
// The exact active subtree is supplied by the caller, including legacy paths
// without a NoteFolder marker. Archived records retain their historical paths.
export async function mutateNoteFolder(db, op, args, requestId, access) {
  const archive = op === 'archive_note_folder';
  if (!access) throw fail('UNSUPPORTED_OPERATION');
  only(args, ['mutation_key','note_scope','note_owner_id','source','members',...(archive ? [] : ['destination'])]);
  const mutationKey = key(args.mutation_key);
  const hash = await digest({ op, args });
  const replay = await groupReceipt(db, mutationKey, hash, requestId);
  if (replay) return replay;
  if (await first(db, 'SELECT request_id FROM lifeos_mutation_keys WHERE mutation_key=?', [mutationKey]))
    throw fail('IDEMPOTENCY_CONFLICT', 'mutation_key');

  const scope = { type: args.note_scope, ownerId: args.note_owner_id ?? null };
  try {
    noteScopeSource(scope.type, scope.ownerId);
  } catch {
    throw fail('INVALID_ARGUMENT', 'note_scope');
  }
  if (scope.type === 'journal' && Object.hasOwn(args,'note_owner_id'))
    throw fail('INVALID_ARGUMENT','note_owner_id');
  if (!validFolder(args.source)) throw fail('INVALID_ARGUMENT','source');
  if (!archive && !relocatedFolderPath(args.source, args.source, args.destination))
    throw fail('INVALID_ARGUMENT','destination');
  if (!Array.isArray(args.members) || !args.members.length)
    throw fail('INVALID_ARGUMENT','members');
  if (args.members.length > MAX_FOLDER_MOVE_RECORDS)
    throw fail('LIMIT_EXCEEDED','members');
  const members = new Map();
  for (const member of args.members) {
    only(member,['id','expected_revision','kind','folder'],'members');
    id(member.id);
    integer(member.expected_revision,'expected_revision');
    if (!['JournalEntry','NoteFolder'].includes(member.kind) || members.has(member.id) ||
        !validFolder(member.folder) || !pathWithin(member.folder,args.source) ||
        (!archive && !relocatedFolderPath(member.folder,args.source,args.destination)))
      throw fail('INVALID_ARGUMENT','members');
    members.set(member.id,member);
  }

  let owner = null;
  if (scope.ownerId) {
    const target = NOTE_SCOPE_FIELDS.find(({type})=>type===scope.type).target;
    owner = await requireRecord(db,scope.ownerId,target,'note_owner_id');
    if (owner.archived_at) throw fail('INVALID_STATE','note_owner_id');
  }
  const source = subtree(scope,args.source);
  const dest = archive ? null : subtree(scope,args.destination);
  const privacy = archive ? access.archiveFolder(scope,args.source) : access.move(scope,args.source,args.destination);
  if (!(await first(db,'SELECT 1 WHERE 1'+privacy.sql,privacy.bind)))
    throw fail('ACCESS_DENIED','folder');
  const rows = (await all(db,'SELECT '+columns+' '+source.sql+' ORDER BY f.id LIMIT 51',source.bind)).map(toRecord);
  if (rows.length > MAX_FOLDER_MOVE_RECORDS) throw fail('LIMIT_EXCEEDED','members');
  if (rows.length !== members.size || rows.some(row=>!members.has(row.id)||!sameMember(row,members.get(row.id))))
    throw fail('REVISION_CONFLICT','members');
  if (dest && await first(db,'SELECT f.id '+dest.sql+' LIMIT 1',dest.bind))
    throw fail('REVISION_CONFLICT','destination');

  const timestamp = now();
  const changes = rows.map(before=>{
    if (archive) return {before,after:{...before,archived_at:timestamp,updated_at:timestamp,revision:before.revision+1}};
    const folder = relocatedFolderPath(before.data.folder,args.source,args.destination);
    if (!folder) throw fail('INVALID_ARGUMENT','destination');
    const after = {...before,data:{...before.data,folder},revision:before.revision+1,updated_at:timestamp};
    if (after.kind==='NoteFolder') after.title=folder.split('/').at(-1);
    validateData(after.kind,after.data);
    return {before,after};
  });
  const payload = JSON.stringify(changes);
  if (bytes(payload)>MAX_PAGE_BYTES) throw fail('LIMIT_EXCEEDED','members');

  const statements = changes.map(({before,after})=>archive ? q(db,
    'UPDATE lifeos_records SET archived_at=?,revision=?,updated_at=?,last_request_id=? WHERE id=? AND revision=? AND archived_at IS NULL',
    [timestamp,after.revision,timestamp,requestId,before.id,before.revision]) : q(db,
    'UPDATE lifeos_records SET title=?,data_json=?,revision=?,updated_at=?,last_request_id=? WHERE id=? AND revision=? AND archived_at IS NULL',
    [after.title,JSON.stringify(after.data),after.revision,timestamp,requestId,before.id,before.revision]));
  statements.push(q(db,'INSERT INTO lifeos_mutation_keys(mutation_key,request_id) VALUES(?,?)',[mutationKey,requestId]));

  // The NOT NULL grouped receipt is the transaction rollback gate. Recheck
  // both complete sets after the writes: no new member may remain at source,
  // and every destination member must belong to this exact operation.
  // An archive must account for every expected row even if a concurrent
  // operation already moved or archived one before this batch started.
  const written = archive ? {
    sql: 'AND (SELECT COUNT(*) FROM lifeos_records WHERE last_request_id=? AND archived_at=?)=?',
    bind: [requestId,timestamp,changes.length],
  } : {
    sql: `AND (SELECT COUNT(*) ${dest.sql})=? AND (SELECT COUNT(*) ${dest.sql} AND f.last_request_id=?)=?`,
    bind: [...dest.bind,changes.length,...dest.bind,requestId,changes.length],
  };
  const gate = `INSERT INTO lifeos_change_groups(request_id,mutation_key,intent_hash,changes_json,created_at)
    SELECT ?,?,?,CASE WHEN
      NOT EXISTS (SELECT 1 ${source.sql})
      ${written.sql}
      AND (? IS NULL OR EXISTS (SELECT 1 FROM lifeos_records o WHERE o.id=? AND o.revision=? AND o.archived_at IS NULL))
      ${privacy.sql}
      THEN ? ELSE NULL END,?`;
  statements.push(q(db,gate,[requestId,mutationKey,hash,...source.bind,...written.bind,
    owner?.id??null,owner?.id??null,owner?.revision??null,...privacy.bind,payload,timestamp]));
  statements.push(q(db,"UPDATE lifeos_requests SET finished_at=?,outcome='ok',target_id=?,result_count=?,target_ids_json=? WHERE id=? AND outcome='started'",
    [timestamp,rows[0].id,rows.length,JSON.stringify(rows.map(r=>r.id)),requestId]));
  try {
    const result = await db.batch(statements);
    if (!Array.isArray(result)||result.length!==statements.length||result.some(item=>!item.success||item.meta?.changes!==1))
      throw fail('OUTCOME_UNKNOWN');
  } catch {
    try {
      const saved = await groupReceipt(db,mutationKey,hash,requestId);
      if (saved) return saved;
      if (await first(db,'SELECT request_id FROM lifeos_mutation_keys WHERE mutation_key=?',[mutationKey]))
        throw fail('IDEMPOTENCY_CONFLICT','mutation_key');
    } catch (error) {
      if (error.lifeosCode==='IDEMPOTENCY_CONFLICT') throw error;
      throw fail('OUTCOME_UNKNOWN');
    }
    // A changed snapshot can be reconciled by replaying the original intent.
    // Never attempt another batch with newly read revisions automatically.
    throw fail('OUTCOME_UNKNOWN');
  }
  return {value:{records:changes.map(change=>change.after),mutation_request_id:requestId,replayed:false},target:rows[0].id,committed:true};
}
