import { fail, id, only, integer, key, bytes } from '../schema.mjs';
import {
  NOTE_CHUNK_BYTES,
  NOTE_WEB_CHUNK_BYTES,
  NOTE_JSON_BYTES,
  NOTE_EDIT_TTL_SECONDS,
  NOTE_EDIT_SLOTS,
  NOTE_EDIT_CHUNKS,
} from '../domain/note-limits.mjs';
import { first, all, q, run } from '../persistence/d1.mjs';
import { digest, now, uuid } from '../persistence/identity.mjs';
import { receipt } from '../persistence/receipts.mjs';
import { getRecord } from '../persistence/records.mjs';
import {
  version,
  bodyBytes,
  encode,
  decode,
  sha256,
  checkedSize,
} from '../persistence/note-bodies.mjs';
import { mutate } from './record-mutations.mjs';

export const noteOps = [
  'note_stat',
  'note_read',
  'note_append',
  'note_edit_begin',
  'note_edit_chunk',
  'note_edit_commit',
  'note_edit_abort',
];
const editOps = new Set(noteOps.slice(4));
const fields = {
  note_stat: ['id'],
  note_read: ['id', 'cursor', 'revision', 'max_bytes'],
  note_append: ['id', 'expected_revision', 'text', 'mutation_key'],
  note_edit_begin: ['id', 'expected_revision', 'total_bytes', 'sha256', 'mutation_key'],
  note_edit_chunk: ['edit_id', 'offset_bytes', 'text', 'mutation_key'],
  note_edit_commit: ['edit_id', 'mutation_key'],
  note_edit_abort: ['edit_id', 'mutation_key'],
};

async function requireNote(db, noteId, access) {
  const record = await getRecord(db, id(noteId));
  if (record?.kind !== 'JournalEntry' || (access && !(await access.allowed(record))))
    throw fail('NOT_FOUND');
  return record;
}

async function checkSnapshot(db, record, revision, access) {
  if (revision === record.revision) return;
  if (revision > record.revision) throw fail('STALE_CURSOR');
  const args = [record.id, revision];
  const row =
    (await first(
      db,
      'SELECT after_json FROM lifeos_changes WHERE record_id=? AND revision=?',
      args,
    )) ??
    (await first(
      db,
      `SELECT json_extract(j.value,'$.after') AS after_json
      FROM lifeos_change_groups g,json_each(g.changes_json) j
      WHERE json_extract(j.value,'$.after.id')=? AND json_extract(j.value,'$.after.revision')=? LIMIT 1`,
      args,
    ));
  if (!row) throw fail('STALE_CURSOR');
  if (access && !(await access.allowed(JSON.parse(row.after_json)))) throw fail('NOT_FOUND');
}

function info(id, revision, { body_bytes, body_sha256 }) {
  return { id, revision, body_bytes, body_sha256 };
}
async function cursorFor(id, revision, offset, hash) {
  return btoa(
    [revision, offset, (await digest([id, revision, offset, hash])).slice(0, 32)].join(':'),
  );
}
// The first web response carries metadata plus a short prefix. Never expose a
// prefix in data.body, which older clients treat as a complete editable note.
export async function openNoteWindow(db, record, access) {
  if (!access || record.kind !== 'JournalEntry' || record.archived_at) throw fail('NOT_FOUND');
  const page = await readNote(db, record, {}, access, NOTE_CHUNK_BYTES);
  const { body_bytes, body_sha256 } = page;
  const meta = { ...record, body_bytes, body_sha256 };
  if (page.eof) return { record: { ...meta, data: { ...record.data, body: page.text } } };
  return { record: { ...meta, body_omitted: true }, note_chunk: page };
}

async function readNote(db, record, args, access, webWindow = 0) {
  let revision = args.revision === undefined ? record.revision : integer(args.revision, 'revision');
  let offset = 0;
  if (args.cursor != null) {
    if (typeof args.cursor !== 'string' || args.cursor.length > 100) throw fail('STALE_CURSOR');
    let parts;
    try {
      parts = atob(args.cursor).split(':');
    } catch {
      throw fail('STALE_CURSOR');
    }
    const [rev, pos] = parts.map(Number);
    if (
      !Number.isSafeInteger(rev) ||
      rev < 1 ||
      !Number.isSafeInteger(pos) ||
      pos <= 0 ||
      (args.revision !== undefined && revision !== rev)
    )
      throw fail('STALE_CURSOR');
    revision = rev;
    offset = pos;
  }
  if (webWindow && (revision !== record.revision || record.archived_at)) throw fail('STALE_CURSOR');
  const max =
    webWindow || integer(args.max_bytes ?? NOTE_CHUNK_BYTES, 'max_bytes', 4, NOTE_CHUNK_BYTES);
  await checkSnapshot(db, record, revision, access);
  const meta = await version(db, record.id, revision, { offset, length: max + 1 });
  if (
    offset &&
    (offset >= meta.body_bytes ||
      args.cursor !== (await cursorFor(record.id, revision, offset, meta.body_sha256)))
  )
    throw fail('STALE_CURSOR');
  const data = new Uint8Array(meta.slice);
  let length = Math.min(data.length, max);
  // Reserve space for two copies, JSON escaping, cursors and the JSON-RPC envelope.
  for (;;) {
    while ((data[length] & 192) === 128) length--;
    const text = decode(data.subarray(0, length));
    const encoded = webWindow ? '' : JSON.stringify(text);
    if (webWindow || bytes(encoded) + bytes(JSON.stringify(encoded)) <= NOTE_JSON_BYTES - 3072) {
      const next = offset + length,
        eof = next === meta.body_bytes;
      return {
        ...info(record.id, revision, meta),
        text,
        offset_bytes: offset,
        eof,
        next_cursor: eof ? null : await cursorFor(record.id, revision, next, meta.body_sha256),
      };
    }
    length = Math.floor(length / 2);
  }
}

function chunk(text) {
  if (typeof text !== 'string' || !text.isWellFormed()) throw fail('INVALID_ARGUMENT', 'text');
  const data = encode(text);
  if (data.length > NOTE_CHUNK_BYTES) throw fail('CHUNK_TOO_LARGE', 'text');
  return data;
}

async function replay(db, mutationKey, hash, access) {
  const row = await first(db, 'SELECT * FROM lifeos_note_receipts WHERE mutation_key=?', [
    mutationKey,
  ]);
  if (row) {
    if (row.intent_hash !== hash) throw fail('IDEMPOTENCY_CONFLICT', 'mutation_key');
    await requireNote(db, row.note_id, access);
    return {
      target: row.note_id,
      replayed: true,
      value: { ...JSON.parse(row.result_json), replayed: true },
    };
  }
  const saved = await receipt(db, mutationKey, hash);
  if (saved) {
    const r = saved.value.record;
    await requireNote(db, r.id, access);
    if (access && !(await access.allowed(r))) throw fail('NOT_FOUND');
    return saved;
  }
  return null;
}

async function compact(db, result, extra = {}) {
  const r = result.value.record;
  if (!r) return result;
  let meta;
  try {
    meta = await version(db, r.id, r.revision);
  } catch {
    throw fail('OUTCOME_UNKNOWN');
  }
  return {
    ...result,
    value: {
      ...info(r.id, r.revision, meta),
      ...extra,
      mutation_request_id: result.value.mutation_request_id,
      replayed: result.value.replayed,
    },
  };
}

// Staging and empty append reserve the global mutation key, but never add a
// user-visible record revision. A failed gate leaves every statement inert.
async function stage(ctx, value, statement, remove = false) {
  const { db, record, access, requestId, hash, mutationKey } = ctx;
  const note = record.id;
  const guard = access?.guard(record) ?? { sql: '', bind: [] };
  const gate =
    ' EXISTS(SELECT 1 FROM lifeos_records WHERE id=? AND revision=? AND archived_at IS NULL' +
    guard.sql +
    ')';
  const params = [note, record.revision, ...guard.bind];
  const result = { ...value, mutation_request_id: requestId };
  const commands = [];
  if (statement)
    commands.push(q(db, statement.sql + ' AND ' + gate, [...statement.args, ...params]));
  commands.push(
    q(
      db,
      'INSERT INTO lifeos_mutation_keys(mutation_key,request_id) SELECT ?,? WHERE ' +
        (statement ? 'EXISTS(SELECT 1 FROM lifeos_note_edits WHERE last_request_id=?)' : gate),
      [mutationKey, requestId, ...(statement ? [requestId] : params)],
    ),
  );
  commands.push(
    q(
      db,
      `INSERT INTO lifeos_note_receipts(mutation_key,intent_hash,note_id,result_json)
    SELECT mutation_key,?,?,? FROM lifeos_mutation_keys WHERE request_id=?`,
      [hash, note, JSON.stringify(result), requestId],
    ),
  );
  if (statement?.chunk)
    commands.push(
      q(
        db,
        `INSERT INTO lifeos_note_chunks(edit_id,offset_bytes,chunk)
    SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM lifeos_mutation_keys WHERE request_id=?)`,
        [...statement.chunk, requestId],
      ),
    );
  if (remove)
    commands.push(q(db, 'DELETE FROM lifeos_note_edits WHERE last_request_id=?', [requestId]));
  commands.push(
    q(
      db,
      `UPDATE lifeos_requests SET finished_at=?,outcome='ok',target_id=?,result_count=1,target_ids_json=json_array(?)
    WHERE id=? AND outcome='started' AND EXISTS(SELECT 1 FROM lifeos_mutation_keys WHERE request_id=?)`,
      [now(), note, note, requestId, requestId],
    ),
  );
  let res;
  try {
    res = await db.batch(commands);
  } catch {
    const prior = await replay(db, mutationKey, hash, access);
    if (prior)
      return prior.value.mutation_request_id === requestId
        ? { target: note, committed: true, value: { ...result, replayed: false } }
        : prior;
    if (await first(db, 'SELECT 1 FROM lifeos_mutation_keys WHERE mutation_key=?', [mutationKey]))
      throw fail('IDEMPOTENCY_CONFLICT', 'mutation_key');
    throw fail('OUTCOME_UNKNOWN');
  }
  if (res[0]?.meta?.changes === 0) {
    const prior = await replay(db, mutationKey, hash, access);
    if (prior) return prior;
    if ((await requireNote(db, note, access)).revision !== record.revision)
      throw fail('REVISION_CONFLICT');
    throw fail(statement?.error ?? 'REVISION_CONFLICT');
  }
  if (res.length !== commands.length || res.some((r) => !r.success || r.meta?.changes !== 1))
    throw fail('OUTCOME_UNKNOWN');
  return { target: note, committed: true, value: { ...result, replayed: false } };
}

export async function collectExpiredEdits(db) {
  return run(db, 'DELETE FROM lifeos_note_edits WHERE expires_at<=unixepoch()');
}
export async function noteOperation(db, op, args, requestId, access) {
  if (access && op === 'note_read' && args?.current === true) {
    only(args, ['id', 'revision', 'cursor', 'current']);
    if (!args.cursor || args.revision === undefined) throw fail('INVALID_ARGUMENT');
    const record = await requireNote(db, args.id, access);
    return {
      target: record.id,
      value: await readNote(db, record, args, access, NOTE_WEB_CHUNK_BYTES),
    };
  }
  only(args, fields[op]);
  if (op === 'note_stat' || op === 'note_read') {
    const record = await requireNote(db, args.id, access);
    if (op === 'note_read')
      return { target: record.id, value: await readNote(db, record, args, access) };
    const { data, ...metadata } = record;
    return {
      target: record.id,
      value: {
        ...metadata,
        ...data,
        ...info(record.id, record.revision, await version(db, record.id, record.revision)),
      },
    };
  }
  const mutationKey = key(args.mutation_key),
    hash = await digest({ op, args });
  const prior = await replay(db, mutationKey, hash, access);
  const extra = op === 'note_append' ? { appended_bytes: chunk(args.text).length } : {};
  if (prior) return compact(db, prior, extra);
  try {
    return await writeNote(db, op, args, requestId, access, mutationKey, hash, extra);
  } catch (error) {
    // A concurrent retry may have advanced the revision or consumed the edit
    // since our first receipt lookup. Reconcile without issuing a second write.
    if (
      ['NOT_FOUND', 'INVALID_OFFSET', 'REVISION_CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(
        error.lifeosCode,
      )
    ) {
      const saved = await replay(db, mutationKey, hash, access);
      if (saved) return compact(db, saved, extra);
    }
    throw error;
  }
}

async function writeNote(db, op, args, requestId, access, mutationKey, hash, extra) {
  const channel = access ? 'web' : 'mcp';
  let edit;
  if (op !== 'note_append') await collectExpiredEdits(db);
  if (editOps.has(op)) {
    if (typeof args.edit_id !== 'string' || !/^edit_[a-f0-9]{32}$/.test(args.edit_id))
      throw fail('INVALID_ARGUMENT', 'edit_id');
    edit = await first(
      db,
      'SELECT * FROM lifeos_note_edits WHERE edit_id=? AND channel=? AND expires_at>unixepoch()',
      [args.edit_id, channel],
    );
    if (!edit) throw fail('NOT_FOUND');
  }
  const record = await requireNote(db, edit?.note_id ?? args.id, access);
  const ctx = { db, record, access, requestId, hash, mutationKey };
  if (op === 'note_edit_abort')
    return stage(
      ctx,
      { edit_id: edit.edit_id, aborted: true },
      {
        sql: 'UPDATE lifeos_note_edits SET last_request_id=? WHERE edit_id=?',
        args: [requestId, edit.edit_id],
        error: 'NOT_FOUND',
      },
      true,
    );
  const revision = edit?.base_revision ?? integer(args.expected_revision, 'expected_revision');
  if (record.revision !== revision) throw fail('REVISION_CONFLICT');
  if (record.archived_at) throw fail('INVALID_STATE');
  if (op === 'note_edit_begin') {
    const size = integer(args.total_bytes, 'total_bytes', 0);
    checkedSize(size);
    if (typeof args.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(args.sha256))
      throw fail('INVALID_ARGUMENT', 'sha256');
    const edit_id = uuid('edit_'),
      expires_at = Math.floor(Date.now() / 1000) + NOTE_EDIT_TTL_SECONDS;
    return stage(
      ctx,
      { edit_id, expires_at, offset_bytes: 0 },
      {
        sql: `INSERT INTO lifeos_note_edits(edit_id,note_id,base_revision,total_bytes,sha256,expires_at,channel,last_request_id)
        SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM lifeos_note_edits)<?`,
        args: [
          edit_id,
          record.id,
          revision,
          size,
          args.sha256,
          expires_at,
          channel,
          requestId,
          NOTE_EDIT_SLOTS,
        ],
        error: 'LIMIT_EXCEEDED',
      },
    );
  }
  if (op === 'note_edit_chunk') {
    const data = chunk(args.text);
    const offset = integer(args.offset_bytes, 'offset_bytes', 0);
    if (!data.length || offset !== edit.received || offset + data.length > edit.total_bytes)
      throw fail('INVALID_OFFSET');
    return stage(
      ctx,
      { edit_id: edit.edit_id, offset_bytes: offset, next_offset_bytes: offset + data.length },
      {
        sql: `UPDATE lifeos_note_edits SET received=received+?,last_request_id=? WHERE edit_id=? AND received=? AND expires_at>unixepoch()
        AND (SELECT count(*) FROM lifeos_note_chunks WHERE edit_id=?)<?`,
        args: [data.length, requestId, edit.edit_id, offset, edit.edit_id, NOTE_EDIT_CHUNKS],
        chunk: [edit.edit_id, offset, data],
        error: 'INVALID_OFFSET',
      },
    );
  }
  let text;
  if (op === 'note_append') {
    const meta = await version(db, record.id, revision);
    if (!extra.appended_bytes) return stage(ctx, { ...info(record.id, revision, meta), ...extra });
    checkedSize(meta.body_bytes + extra.appended_bytes);
    text = decode(await bodyBytes(db, record.id, meta.revision)) + args.text;
  } else {
    if (edit.received !== edit.total_bytes) throw fail('INVALID_OFFSET');
    const parts = await all(
      db,
      'SELECT offset_bytes,chunk FROM lifeos_note_chunks WHERE edit_id=? ORDER BY offset_bytes',
      [edit.edit_id],
    );
    const data = new Uint8Array(edit.total_bytes);
    let offset = 0;
    for (const part of parts) {
      if (part.offset_bytes !== offset) throw fail('INVALID_OFFSET');
      data.set(part.chunk, offset);
      offset += part.chunk.length;
    }
    if (offset !== data.length) throw fail('INVALID_OFFSET');
    if ((await sha256(data)) !== edit.sha256) throw fail('HASH_MISMATCH');
    text = decode(data);
  }
  const saved = await mutate(
    db,
    'update',
    { id: record.id, expected_revision: revision, data: { body: text }, mutation_key: mutationKey },
    requestId,
    access,
    { hash, editId: edit?.edit_id },
  );
  return compact(db, saved, extra);
}
