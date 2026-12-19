import {legacyNote} from '../scripts/legacy-note-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, expectError, count } from './test-fixture.mjs';
import { bytes, MAX_NOTE_DATA_BYTES, MAX_DATA_BYTES, MAX_PAGE_BYTES } from './schema.mjs';

const sql = readFileSync(new URL('../migrations/0008_lifeos_note_capacity.sql', import.meta.url), 'utf8');
const ok = (result) => assert.equal(result.status, 'ok', JSON.stringify(result.error || {}));

test('note capacity migration preserves populated records, attachments, revisions and receipts', async () => {
  const f = fixture({ legacyNoteLimits: true });
  const area = await f.create('Area', 'Area');
  const project = await f.create('Project', 'Project', {}, { area_id: area.id });
  const args = { kind: 'JournalEntry', title: 'Document', project_id: project.id, data: { date: '2026-12-13', body: 'Original' }, mutation_key: f.mutation() };
  const db=f.env.TELEGRAM_COORDINATOR;
  const note = await legacyNote(db,args);
  await legacyNote(db,{id:note.id,expected_revision:1,mutation_key:f.mutation(),data:{body:'Revision 2'}},note);
  // Synthetic ready attachment uses an existing reserved mutation key.
  f.sqlite.prepare("INSERT INTO lifeos_attachments(id,record_id,owner_revision,name,mime,size,sha256,state,revision,upload_key,intent_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
    'att_' + 'a'.repeat(32), note.id, 1, 'sample.pdf', 'application/pdf', 123, '0'.repeat(64), 'ready', 1, args.mutation_key, 'synthetic', note.created_at, note.updated_at
  );
  const tables = ['lifeos_records', 'lifeos_changes', 'lifeos_attachments', 'lifeos_requests', 'lifeos_mutation_keys', 'lifeos_change_groups', 'telegram_gate', 'telegram_access_state'];
  const snapshot = () => tables.map(table => f.sqlite.prepare('SELECT * FROM ' + table + ' ORDER BY 1').all());
  const indexes = () => f.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL ORDER BY name").all();
  const before = snapshot(), beforeIndexes = indexes();
  f.sqlite.exec('BEGIN');
  try {
    f.sqlite.exec(sql);
    assert.throws(() => f.sqlite.exec("INSERT INTO lifeos_records(id) VALUES ('broken')"));
  } finally { f.sqlite.exec('ROLLBACK'); }
  assert.deepEqual(snapshot(), before);
  f.sqlite.exec('BEGIN;\n' + sql + '\nCOMMIT;');
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(indexes(), beforeIndexes);
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(sql, readFileSync(new URL('../drizzle/0008_lifeos_note_capacity.sql', import.meta.url), 'utf8'));
  const migration = readFileSync(new URL('../migrations/0011_lifeos_note_bodies.sql',import.meta.url),'utf8');
  assert.equal(migration,readFileSync(new URL('../drizzle/0011_lifeos_note_bodies.sql',import.meta.url),'utf8'));
  f.sqlite.exec('BEGIN;'+migration+'COMMIT;');
  assert.throws(()=>f.sqlite.prepare("UPDATE lifeos_records SET data_json=? WHERE id=?").run(JSON.stringify(note.data),note.id));
  const replay = await f.call('create', args);
  assert.equal(replay.replayed, true);
  const {body_bytes,body_sha256,...snapshotRecord}=replay.record;
  assert.deepEqual(snapshotRecord,note);
  assert.equal(body_bytes,8);
  assert.equal((await f.call('note_read',{id:note.id,revision:1})).text,'Original');
  assert.equal((await f.call('get',{id:note.id})).record.data.body,'Revision 2');
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
  f.sqlite.close();
});

test('large Markdown notes remain within request and full history page budgets', async () => {
  const f = fixture();
  const date = '2026-12-13';
  const empty = { date, body: '' };
  const length = 49152 - bytes(JSON.stringify(empty));
  const body = 'a'.repeat(length);
  const note = await f.create('JournalEntry', 'Large', { date, body });
  assert.equal(note.body_bytes,length);
  assert.equal(note.body_omitted,true);
  const next = (await f.call('note_replace',{id:note.id,expected_revision:1,mutation_key:f.mutation(),data:{body:'b'+body.slice(1)}})).record;
  const history = await f.call('history', { id: note.id, limit: 1 });
  ok(history);
  assert.equal(history.items[0].before.body_omitted,true);
  assert.equal(history.items[0].after.body_omitted,true);
  assert.equal((await f.call('note_read',{id:note.id,revision:1})).text,body.slice(0,8192));
  assert.ok(bytes(JSON.stringify(history.items)) < MAX_PAGE_BYTES);
  assert.equal((await f.call('get', { id: note.id })).record.data.body, 'b'+body.slice(1));
  const cyrillic = await f.create('JournalEntry', 'Cyrillic', { date, body: 'Я'.repeat(23000) });
  const escaped = await f.create('JournalEntry', 'Escaped', { date, body: '\\'.repeat(23000) });
  let cursor = null, ids = [];
  do {
    const page = await f.call('list', { kind: 'JournalEntry', full: true, limit: 50, cursor });
    ok(page);
    assert.ok(bytes(JSON.stringify(page.items)) <= MAX_PAGE_BYTES);
    assert.ok(page.items.every(row=>typeof row.data.body==="string" && !row.body_omitted));
    ids.push(...page.items.map(row => row.id));
    cursor = page.next_cursor;
  } while (cursor);
  assert.deepEqual(new Set(ids), new Set([note.id, cyrillic.id, escaped.id]));
  assert.equal(ids.length, 3);
  const before = count(f, 'lifeos_records');
  for (const bad of ['x'.repeat(1048577),'Я'.repeat(524289),'\\'.repeat(1048577)]) {
    expectError(await f.call('note_import',{kind:'JournalEntry',title:'Too large',data:{date,body:bad},mutation_key:f.mutation()}),'NOTE_TOO_LARGE');
  }
  assert.equal(MAX_NOTE_DATA_BYTES,16384);
  expectError(await f.call('create', { kind: 'Task', title: 'Not a note', data: { description: 'Я'.repeat(8000), notes: 'Я'.repeat(8000) }, mutation_key: f.mutation() }), 'LIMIT_EXCEEDED');
  assert.equal(count(f, 'lifeos_records'), before);
  assert.equal(MAX_DATA_BYTES, 16384);
  const task = await f.create('Task', 'Task');
  assert.throws(() => f.sqlite.prepare('UPDATE lifeos_records SET data_json=? WHERE id=?').run(JSON.stringify({body:'a'.repeat(17000)}),task.id));
  const archived = await f.call('archive',{id:next.id,expected_revision:next.revision,mutation_key:f.mutation()});
  ok(archived);
  const restored = await f.call('restore',{id:next.id,expected_revision:archived.record.revision,mutation_key:f.mutation()});
  ok(restored);
  assert.equal(restored.record.body_sha256,next.body_sha256);
  f.sqlite.close();
});

test('a restorable backup precedes cutover for active and archived documents',async()=>{
  const {backup}=await import('node:sqlite');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {rehearse}=await import('../scripts/rehearse-note-migration.mjs');
  const dir=await mkdtemp(join(tmpdir(),'lifeos-notes-'));
  const f=fixture({legacyNoteLimits:true});
  try{
    f.sqlite.exec(sql);
    const db=f.env.TELEGRAM_COORDINATOR;
    for(const archived of [false,true]){
      const current=await legacyNote(db,{kind:'JournalEntry',title:'Daily',mutation_key:f.mutation(),data:{
        date:'2026-11-30',folder:'A/B',favorite:true,tags:'tag',body:'\ufeff  Дневник\r\n'+'😀'.repeat(9500)}});
      const source=current.data.folder;
      const operation=archived?'archive_note_folder':'move_note_folder';
      ok(await f.call(operation,{
        note_scope:'journal',source,...(!archived&&{destination:'Moved'}),mutation_key:f.mutation(),
        members:[{id:current.id,kind:current.kind,expected_revision:1,folder:source}]
      }));
    }
    const source=join(dir,'before.sqlite'),dest=join(dir,'backup.sqlite');
    await backup(f.sqlite,source);
    assert.deepEqual(await rehearse(source,dest),{notes:2,archived:1,snapshots:8,verified:true});
    await assert.rejects(rehearse(source,dest),{code:'EEXIST'});
  }finally{f.sqlite.close();await rm(dir,{recursive:true})}
});
