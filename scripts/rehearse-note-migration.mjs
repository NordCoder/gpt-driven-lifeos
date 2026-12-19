// Run on a trusted local SQLite export. Never modifies the source or prints record data.
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { chmod, mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { canonical } from '../lifeos/schema.mjs';

const sha = (value) => createHash('sha256').update(value).digest('hex');
function fingerprint(db, migrated) {
  const digest = createHash('sha256');
  let notes = 0,
    archived = 0,
    snapshots = 0;
  const body =
    migrated &&
    db.prepare(
      'SELECT body,sha256 FROM lifeos_note_bodies WHERE note_id=? AND revision<=? ORDER BY revision DESC LIMIT 1',
    );
  function add(record) {
    if (!record || record.kind !== 'JournalEntry') return;
    const version = migrated && body.get(record.id, record.revision);
    if (migrated && (!version || Object.hasOwn(record.data, 'body')))
      throw Error('Missing version or duplicate body');
    const hash = sha(migrated ? version.body : record.data.body);
    if (version?.sha256 && hash !== version.sha256) throw Error('Body hash mismatch');
    delete record.data.body;
    digest.update(canonical([record, hash]));
    snapshots++;
  }
  for (const { data_json, note_payload_guard, ...rest } of db
    .prepare("SELECT * FROM lifeos_records WHERE kind='JournalEntry' ORDER BY id")
    .iterate()) {
    notes++;
    if (rest.archived_at) archived++;
    add({ ...rest, data: JSON.parse(data_json) });
  }
  for (const row of db
    .prepare(
      "SELECT before_json,after_json FROM lifeos_changes WHERE json_extract(after_json,'$.kind')='JournalEntry' ORDER BY record_id,revision",
    )
    .iterate()) {
    add(JSON.parse(row.before_json));
    add(JSON.parse(row.after_json));
  }
  for (const { changes_json } of db
    .prepare('SELECT changes_json FROM lifeos_change_groups ORDER BY request_id')
    .iterate()) {
    for (const entry of JSON.parse(changes_json)) {
      add(entry.before);
      add(entry.after);
    }
  }
  if (
    db.prepare('PRAGMA foreign_key_check').get() ||
    db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok'
  )
    throw Error('SQLite integrity check failed');
  return { notes, archived, snapshots, checksum: digest.digest('hex') };
}

export async function rehearse(source, destination) {
  const file = await open(destination, 'wx', 0o600);
  await file.close();
  const scratch = await mkdtemp(join(dirname(destination), '.note-restore-'));
  const restored = join(scratch, 'restore.sqlite');
  let db;
  try {
    db = new DatabaseSync(source, { readOnly: true });
    const before = fingerprint(db, false);
    await backup(db, destination);
    db.close();
    await chmod(destination, 0o600);
    db = new DatabaseSync(destination, { readOnly: true });
    await backup(db, restored);
    db.close();
    db = new DatabaseSync(restored);
    if (fingerprint(db, false).checksum !== before.checksum) throw Error('Restore mismatch');
    const migration = await readFile(
      new URL('../migrations/0011_lifeos_note_bodies.sql', import.meta.url),
      'utf8',
    );
    db.exec('BEGIN IMMEDIATE;' + migration);
    const after = fingerprint(db, true);
    if (canonical(before) !== canonical(after)) throw Error('Migration mismatch');
    db.exec('COMMIT');
    return {
      notes: before.notes,
      archived: before.archived,
      snapshots: before.snapshots,
      verified: true,
    };
  } finally {
    if (db?.isOpen) db.close();
    await rm(scratch, { recursive: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 4) throw Error();
    console.log(JSON.stringify(await rehearse(process.argv[2], process.argv[3])));
  } catch {
    console.error(
      'Note migration rehearsal failed. Do not cut over. Use a readable pre-0011 SQLite snapshot and a new backup path.',
    );
    process.exitCode = 1;
  }
}
