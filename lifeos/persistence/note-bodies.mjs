import { fail } from '../schema.mjs';
import {
  fitsNoteEnvelope,
  NOTE_INLINE_BYTES,
  MAX_NOTE_BODY_BYTES,
} from '../domain/note-limits.mjs';
import { first, q } from './d1.mjs';

export const encode = (text) => new TextEncoder().encode(text);
export const decode = (bytes) =>
  new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
export async function sha256(data) {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function checkedSize(size) {
  if (size > MAX_NOTE_BODY_BYTES) throw Object.assign(fail('NOTE_TOO_LARGE', 'body'), { size });
}

const versionSql =
  ' FROM lifeos_note_bodies WHERE note_id=? AND revision<=? ORDER BY revision DESC LIMIT 1';
export async function version(db, id, revision) {
  const row = await first(
    db,
    'SELECT revision,length(body) AS body_bytes,sha256 AS body_sha256' + versionSql,
    [id, revision],
  );
  if (!row) throw fail('STALE_CURSOR');
  if (!row.body_sha256) {
    // Pre-0011 SQLite snapshots cannot compute SHA-256 inside SQL. Cache once.
    row.body_sha256 = await sha256(await bodyBytes(db, id, row.revision));
    await q(
      db,
      'UPDATE lifeos_note_bodies SET sha256=? WHERE note_id=? AND revision=? AND sha256 IS NULL',
      [row.body_sha256, id, row.revision],
    ).run();
  }
  return row;
}

export async function bodyBytes(db, id, revision, offset = 0, length = MAX_NOTE_BODY_BYTES) {
  const row = await first(
    db,
    'SELECT substr(body,?,?) AS data FROM lifeos_note_bodies WHERE note_id=? AND revision=?',
    [offset + 1, length, id, revision],
  );
  if (!row) throw fail('STALE_CURSOR');
  return new Uint8Array(row.data);
}

export async function projectNote(db, record, mode) {
  if (record?.kind !== 'JournalEntry') return record;
  const meta = await version(db, record.id, record.revision);
  const { body_bytes, body_sha256 } = meta;
  const result = { ...record, body_bytes, body_sha256 };
  if (mode === 'full' || (mode !== 'compact' && body_bytes <= NOTE_INLINE_BYTES)) {
    const data = { ...record.data, body: decode(await bodyBytes(db, record.id, meta.revision)) };
    const complete = { ...result, data };
    if (
      mode !== 'mcp' ||
      fitsNoteEnvelope({ status: 'ok', request_id: 'req_' + '0'.repeat(32), record: complete })
    )
      return complete;
  }
  return { ...result, body_omitted: true };
}

// One bounded projection per list page. Never fetch a page of megabyte bodies.
export const withInlineNotes = (
  query,
  web,
) => `SELECT f.*, length(b.body) AS body_bytes, b.sha256 AS body_sha256,
  CASE WHEN length(b.body)<=${web ? 48 * 1024 : NOTE_INLINE_BYTES}
    THEN CASE WHEN length(CAST(json_quote(CAST(b.body AS TEXT)) AS BLOB))<=65536 THEN b.body END END AS inline_body
  FROM (${query}) f LEFT JOIN lifeos_note_bodies b
    ON f.kind='JournalEntry' AND b.note_id=f.id
    AND b.revision=(SELECT max(revision) FROM lifeos_note_bodies WHERE note_id=f.id AND revision<=f.revision)
  ORDER BY f.id`;
export async function inlineNote(record, row) {
  if (record.kind !== 'JournalEntry') return record;
  if (row.body_bytes == null) throw fail('STALE_CURSOR');
  record.body_bytes = row.body_bytes;
  if (row.body_sha256) record.body_sha256 = row.body_sha256;
  if (row.inline_body == null) return { ...record, body_omitted: true };
  const data = new Uint8Array(row.inline_body);
  record.body_sha256 ??= await sha256(data);
  record.data.body = decode(data);
  return record;
}

export async function bodyStatements(db, record, previous, requestId, options, web) {
  if (record.kind !== 'JournalEntry') {
    if (options) throw fail('INVALID_ARGUMENT', 'kind');
    return [];
  }
  const supplied = Object.hasOwn(record.data, 'body');
  if (previous && !supplied) return [];
  if (previous && !options) {
    // A heavily escaped short body can also be omitted from MCP get.
    const omitted = web
      ? (await version(db, record.id, previous.revision)).body_bytes > NOTE_INLINE_BYTES
      : (await projectNote(db, previous, 'mcp')).body_omitted;
    if (omitted) throw fail('INVALID_STATE', 'note_edit_begin');
  }
  const body = record.data.body ?? '';
  const data = encode(body);
  checkedSize(data.length);
  const hash = await sha256(data);
  delete record.data.body;
  const statements = [
    q(
      db,
      `INSERT INTO lifeos_note_bodies(note_id,revision,body,sha256)
    SELECT id,revision,CAST(? AS BLOB),? FROM lifeos_records WHERE id=? AND last_request_id=?`,
      [body.includes('\0') ? data : body, hash, record.id, requestId],
    ),
  ];
  if (options?.editId)
    statements.push(
      q(
        db,
        `DELETE FROM lifeos_note_edits WHERE edit_id=?
    AND EXISTS(SELECT 1 FROM lifeos_records WHERE id=? AND last_request_id=?)`,
        [options.editId, record.id, requestId],
      ),
    );
  return statements;
}
