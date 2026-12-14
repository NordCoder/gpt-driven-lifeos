import { fail, id, integer, key, only } from '../schema.mjs';
import { first, all, q, run } from '../persistence/d1.mjs';
import { digest, now, uuid } from '../persistence/identity.mjs';
import {
  validateMetadata,
  uploadAttachment,
  downloadAttachment,
  deleteAttachment,
} from './attachment-storage.mjs';

export const fileOperations = [
  'attachment_upload',
  'attachment_download',
  'attachment_list',
  'attachment_remove',
];
const allowed = new Set(['Area', 'Project', 'Task', 'JournalEntry']);
const visible = 'id,record_id,name,mime,size,sha256,revision,created_at';
const lookup = (db, file) => first(db, 'SELECT * FROM lifeos_attachments WHERE id=?', [file]);
const reserve = (db, mutation, request) =>
  q(db, 'INSERT INTO lifeos_mutation_keys(mutation_key,request_id) VALUES(?,?)', [
    mutation,
    request,
  ]);

async function upload(db, bucket, owner, args, body, request) {
  only(args, ['id', 'expected_revision', 'mutation_key', 'name', 'size', 'sha256', 'mime']);
  validateMetadata(args);
  if (
    typeof args.mime !== 'string' ||
    args.mime.length > 120 ||
    !/^[-\w.+]+\/[-\w.+]+$/.test(args.mime)
  )
    throw fail('INVALID_ARGUMENT', 'mime');
  const mutation = key(args.mutation_key);
  const revision = integer(args.expected_revision, 'expected_revision');
  const hash = await digest(args);
  const find = () => first(db, 'SELECT * FROM lifeos_attachments WHERE upload_key=?', [mutation]);
  let row = await find();
  if (!row) {
    if (owner.revision !== revision) throw fail('REVISION_CONFLICT');
    const timestamp = now();
    try {
      await db.batch([
        reserve(db, mutation, request),
        q(
          db,
          `INSERT INTO lifeos_attachments
    (id,record_id,owner_revision,name,mime,size,sha256,state,revision,upload_key,intent_hash,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,'pending',1,?,?,?,?)`,
          [
            uuid('los_'),
            owner.id,
            revision,
            args.name,
            args.mime,
            args.size,
            args.sha256,
            mutation,
            hash,
            timestamp,
            timestamp,
          ],
        ),
      ]);
    } catch {
      if (
        !(await find()) &&
        (await first(db, 'SELECT 1 FROM lifeos_mutation_keys WHERE mutation_key=?', [mutation]))
      )
        throw fail('IDEMPOTENCY_CONFLICT');
    }
    row = await find();
    if (!row) throw fail('OUTCOME_UNKNOWN');
  }
  if (row.intent_hash !== hash) throw fail('IDEMPOTENCY_CONFLICT');
  if (row.state === 'ready') return { id: row.id, revision: row.revision, replayed: true };
  if (row.state !== 'pending') throw fail('INVALID_STATE');
  if (owner.revision !== revision) throw fail('REVISION_CONFLICT');
  try {
    await uploadAttachment(bucket, row, body);
    await run(
      db,
      `UPDATE lifeos_attachments SET state='ready',revision=2,updated_at=?
   WHERE id=? AND state='pending' AND revision=1 AND EXISTS
   (SELECT 1 FROM lifeos_records WHERE id=? AND revision=? AND archived_at IS NULL)`,
      [now(), row.id, owner.id, revision],
    );
    const final = await lookup(db, row.id);
    if (final?.state === 'pending') throw fail('REVISION_CONFLICT');
    if (final?.state !== 'ready') throw fail('OUTCOME_UNKNOWN');
    return { id: row.id, revision: final.revision };
  } catch (error) {
    if (error.lifeosCode === 'INVALID_ARGUMENT' || error.lifeosCode === 'REVISION_CONFLICT')
      throw error;
    throw fail('OUTCOME_UNKNOWN');
  }
}

async function remove(db, bucket, row, args, request) {
  const mutation = key(args.mutation_key);
  const revision = integer(args.expected_revision, 'expected_revision');
  if (row.removal_key && row.removal_key !== mutation) throw fail('INVALID_STATE');
  // The removal receipt advances the original ready revision once per phase.
  const advances = { ready: 0, deleting: 1, deleted: 2 }[row.state];
  if (advances === undefined) throw fail('INVALID_STATE');
  if (revision !== row.revision - advances) throw fail('REVISION_CONFLICT');
  if (row.state === 'deleted') return { id: row.id, replayed: true };
  if (row.state === 'ready') {
    try {
      await db.batch([
        reserve(db, mutation, request),
        q(
          db,
          `UPDATE lifeos_attachments
    SET state='deleting',removal_key=?,revision=revision+1,updated_at=?
    WHERE id=? AND state='ready' AND revision=?`,
          [mutation, now(), row.id, revision],
        ),
      ]);
    } catch {
      const saved = await lookup(db, row.id);
      if (saved?.removal_key !== mutation) {
        if (await first(db, 'SELECT 1 FROM lifeos_mutation_keys WHERE mutation_key=?', [mutation]))
          throw fail('IDEMPOTENCY_CONFLICT');
        throw fail('OUTCOME_UNKNOWN');
      }
    }
    row = await lookup(db, row.id);
  }
  if (row?.removal_key !== mutation) throw fail('INVALID_STATE');
  if (row.state === 'deleted') return { id: row.id, replayed: true };
  try {
    await deleteAttachment(bucket, row);
    await run(
      db,
      `UPDATE lifeos_attachments SET state='deleted',revision=revision+1,updated_at=? WHERE id=? AND state='deleting' AND removal_key=?`,
      [now(), row.id, mutation],
    );
  } catch {
    throw fail('OUTCOME_UNKNOWN');
  }
  return { id: row.id };
}

// Called only after web owner authorization and durable request audit start.
export async function files(db, bucket, operation, args, body, request, access) {
  if (!bucket) throw fail('NOT_CONFIGURED');
  const target = id(args.id);
  const owner = await first(
    db,
    'SELECT id,kind,revision FROM lifeos_records f WHERE id=? AND archived_at IS NULL' +
      (access ? ' AND '+access.list.sql : ''),
    [target,...(access?.list.bind??[])],
  );
  if (!owner || !allowed.has(owner.kind)) throw fail('INVALID_REFERENCE', 'id');
  let value;
  if (operation === 'attachment_list') {
    only(args, ['id', 'cursor']);
    const cursor = args.cursor == null ? '' : id(args.cursor, 'cursor');
    const rows = await all(
      db,
      `SELECT ${visible} FROM lifeos_attachments WHERE record_id=? AND state='ready' AND id>? ORDER BY id LIMIT 101`,
      [target, cursor],
    );
    value = {
      items: rows.slice(0, 100),
      partial: rows.length > 100,
      next_cursor: rows.length > 100 ? rows[99].id : null,
    };
  } else if (operation === 'attachment_upload') {
    value = await upload(db, bucket, owner, args, body, request);
  } else {
    const removing = operation === 'attachment_remove';
    only(
      args,
      removing ? ['id', 'file_id', 'expected_revision', 'mutation_key'] : ['id', 'file_id'],
    );
    const row = await lookup(db, id(args.file_id, 'file_id'));
    if (!row || row.record_id !== target) throw fail('NOT_FOUND');
    if (removing) value = await remove(db, bucket, row, args, request);
    else if (operation === 'attachment_download' && row.state === 'ready')
      value = { download: await downloadAttachment(bucket, row) };
    else throw fail('NOT_FOUND');
  }
  return {
    target,
    value,
    replayed: value.replayed,
    resultCount: value.items?.length ?? 1,
    targets: [target],
  };
}

// Maintenance entry point for isolated tests and a future authorized scheduler.
// Never reclaim ready objects. Retained tombstones also fence very late PUTs.
export async function collectExpiredAttachments(db, bucket) {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const rows = await all(
    db,
    `SELECT id,state,revision FROM lifeos_attachments
 WHERE state IN ('pending','deleting') AND updated_at < ? ORDER BY updated_at,id LIMIT 25`,
    [cutoff],
  );
  let removed = 0;
  for (const row of rows) {
    if (row.state === 'pending') {
      const claimed = await run(
        db,
        `UPDATE lifeos_attachments SET state='deleting',revision=revision+1,updated_at=?
    WHERE id=? AND revision=? AND state='pending' AND updated_at < ?`,
        [now(), row.id, row.revision, cutoff],
      );
      if (!claimed) continue;
    }
    await deleteAttachment(bucket, { id: row.id, state: 'deleting' });
    removed += await run(
      db,
      `UPDATE lifeos_attachments SET state='deleted',revision=revision+1,updated_at=? WHERE id=? AND state='deleting'`,
      [now(), row.id],
    );
  }
  return removed;
}
