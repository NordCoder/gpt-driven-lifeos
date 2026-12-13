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
  const made = await f.call('create', args);
  ok(made);
  const note = made.record;
  await f.update(note, { data: { body: 'Revision 2' } });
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
  const replay = await f.call('create', args);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.record, note);
  f.sqlite.close();
});

test('large Markdown notes remain within request and full history page budgets', async () => {
  const f = fixture();
  const date = '2026-12-13';
  const empty = { date, body: '' };
  const length = MAX_NOTE_DATA_BYTES - bytes(JSON.stringify(empty));
  const body = 'a'.repeat(length);
  const note = await f.create('JournalEntry', 'Large', { date, body });
  assert.equal(bytes(JSON.stringify(note.data)), MAX_NOTE_DATA_BYTES);
  const next = await f.update(note, { data: { body: 'b' + body.slice(1) } });
  const history = await f.call('history', { id: note.id, limit: 1 });
  ok(history);
  assert.equal(history.items[0].before.data.body, body);
  assert.equal(history.items[0].after.data.body, next.data.body);
  assert.ok(bytes(JSON.stringify(history.items)) < MAX_PAGE_BYTES);
  assert.equal((await f.call('get', { id: note.id })).record.data.body, next.data.body);
  const cyrillic = await f.create('JournalEntry', 'Cyrillic', { date, body: 'Я'.repeat(23000) });
  const escaped = await f.create('JournalEntry', 'Escaped', { date, body: '\\'.repeat(23000) });
  let cursor = null, ids = [];
  do {
    const page = await f.call('list', { kind: 'JournalEntry', full: true, limit: 50, cursor });
    ok(page);
    assert.ok(bytes(JSON.stringify(page.items)) <= MAX_PAGE_BYTES);
    ids.push(...page.items.map(row => row.id));
    cursor = page.next_cursor;
  } while (cursor);
  assert.deepEqual(new Set(ids), new Set([note.id, cyrillic.id, escaped.id]));
  assert.equal(ids.length, 3);
  const before = count(f, 'lifeos_records');
  for (const bad of [body+'x', 'Я'.repeat(25000), '\\'.repeat(25000)]) {
    expectError(await f.call('create', { kind: 'JournalEntry', title: 'Too large', data: { date, body: bad }, mutation_key: f.mutation() }), 'LIMIT_EXCEEDED');
  }
  expectError(await f.call('create', { kind: 'Task', title: 'Not a note', data: { description: 'Я'.repeat(8000), notes: 'Я'.repeat(8000) }, mutation_key: f.mutation() }), 'LIMIT_EXCEEDED');
  assert.equal(count(f, 'lifeos_records'), before);
  assert.equal(MAX_DATA_BYTES, 16384);
  const task = await f.create('Task', 'Task');
  assert.throws(() => f.sqlite.prepare('UPDATE lifeos_records SET data_json=? WHERE id=?').run(JSON.stringify({body:'a'.repeat(17000)}),task.id));
  const archived = await f.call('archive',{id:next.id,expected_revision:next.revision,mutation_key:f.mutation()});
  ok(archived);
  const restored = await f.call('restore',{id:next.id,expected_revision:archived.record.revision,mutation_key:f.mutation()});
  ok(restored);
  assert.equal(restored.record.data.body,next.data.body);
  f.sqlite.close();
});
