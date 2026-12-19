import { digest, now, uuid } from '../lifeos/persistence/identity.mjs';
import { q } from '../lifeos/persistence/d1.mjs';

// Seed the historical layout without running a new writer against old tables.
export async function legacyNote(db, args, previous = null) {
  const requestId = uuid('req_'),
    time = now(),
    revision = previous ? previous.revision + 1 : 1;
  const record = previous
    ? { ...previous, revision, updated_at: time, data: { ...previous.data, ...args.data } }
    : {
        id: uuid('los_'),
        kind: 'JournalEntry',
        title: args.title,
        data: args.data,
        area_id: args.area_id ?? null,
        project_id: args.project_id ?? null,
        collection_id: null,
        revision,
        created_at: time,
        updated_at: time,
        archived_at: null,
      };
  const op = previous ? 'update' : 'create';
  await db.batch([
    q(
      db,
      "INSERT INTO lifeos_requests(id,channel,operation,started_at,finished_at,outcome,target_id) VALUES(?,'web',?,?,?,'ok',?)",
      [requestId, op, time, time, record.id],
    ),
    previous
      ? q(
          db,
          'UPDATE lifeos_records SET data_json=?,revision=?,updated_at=?,last_request_id=? WHERE id=?',
          [JSON.stringify(record.data), revision, time, requestId, record.id],
        )
      : q(db, 'INSERT INTO lifeos_records VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [
          record.id,
          record.kind,
          record.title,
          JSON.stringify(record.data),
          record.area_id,
          record.project_id,
          null,
          1,
          time,
          time,
          null,
          requestId,
        ]),
    q(db, 'INSERT INTO lifeos_mutation_keys VALUES(?,?)', [args.mutation_key, requestId]),
    q(db, 'INSERT INTO lifeos_changes VALUES(?,?,?,?,?,?,?,?)', [
      requestId,
      args.mutation_key,
      await digest({ op, args }),
      record.id,
      revision,
      previous ? JSON.stringify(previous) : null,
      JSON.stringify(record),
      time,
    ]),
  ]);
  return record;
}
