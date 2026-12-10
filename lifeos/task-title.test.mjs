import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, count, expectError } from './test-fixture.mjs';
import { MAX_TASK_TITLE_JSON_BYTES, MAX_PAGE_BYTES, bytes } from './schema.mjs';

const sql = readFileSync(new URL('../migrations/0006_lifeos_task_titles.sql', import.meta.url), 'utf8');
const read = async (f, id) => (await f.call('get', { id })).record;
const okay = (result) => assert.equal(result.status, 'ok', JSON.stringify(result.error || {}));

test('0006 upgrades populated legacy database without changing records, links, history, receipts or Telegram', async () => {
  const f = fixture({ legacyTitles: true });
  const a = await f.create('Area', 'Area');
  const p = await f.create('Project', 'Project', {}, { area_id: a.id });
  const collection = await f.create('Collection', 'Table', { fields: [] }, { area_id: a.id });
  await f.create('CollectionRecord', 'Row', {}, { collection_id: collection.id });
  const args = { kind: 'Task', title: 'Root', mutation_key: f.mutation(), area_id: a.id, project_id: p.id };
  const root = (await f.call('create', args)).record;
  const child = await f.create('Task', 'Child', { parent_id: root.id }, { project_id: p.id });
  const archived = await f.create('Task', 'Archived task');
  okay(await f.call('archive', { id: archived.id, expected_revision: archived.revision, mutation_key: f.mutation() }));
  await f.create('DailyPlan', 'Plan', { date: '2027-01-01', task_ids: [root.id] });
  await f.create('WeeklyPlan', 'Plan', { week_start: '2026-12-28' });
  const completeArgs = { id: root.id, expected_revision: root.revision, mutation_key: f.mutation() };
  const completed = await f.call('complete_tree', completeArgs);
  okay(completed);
  f.sqlite.exec("UPDATE telegram_gate SET generation=12,owner='synthetic-lease' WHERE slot=1");
  const tables = ['lifeos_records', 'lifeos_changes', 'lifeos_change_groups', 'lifeos_mutation_keys', 'lifeos_requests', 'telegram_gate', 'telegram_access_state'];
  const snapshot = () => tables.map(table => f.sqlite.prepare('SELECT * FROM ' + table + ' ORDER BY 1').all());
  const indexes = () => f.sqlite.prepare("SELECT name,sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL AND tbl_name='lifeos_records' ORDER BY name").all();
  const before = snapshot();
  const oldIndexes = indexes();
  // A failure even after the table rebuild must roll back the entire migration.
  f.sqlite.exec('BEGIN');
  try {
    f.sqlite.exec(sql);
    assert.throws(() => f.sqlite.exec("INSERT INTO lifeos_records(id) VALUES ('broken')"));
  } finally {
    f.sqlite.exec('ROLLBACK');
  }
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(indexes(), oldIndexes);
  f.sqlite.exec('BEGIN;\n' + sql + '\nCOMMIT;');
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(indexes(), oldIndexes);
  assert.equal(f.sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE '%_title_v2'").get().n, 0);
  assert.equal(sql, readFileSync(new URL('../drizzle/0006_lifeos_task_titles.sql', import.meta.url), 'utf8'));
  const replay = await f.call('create', args);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.record, root);
  const grouped = await f.call('complete_tree', completeArgs);
  assert.equal(grouped.replayed, true);
  assert.deepEqual(grouped.records, completed.records);
  const history = await f.call('history', { id: child.id });
  assert.equal(history.items[0].before.data.parent_id, root.id);
  assert.equal(history.items[0].after.data.status, 'done');
  const long = 'Д'.repeat(10000);
  const current = await read(f, child.id);
  const updated = await f.update(current, { title: long });
  assert.equal((await read(f, child.id)).title, long);
  assert.equal(updated.data.parent_id, root.id);
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  f.sqlite.close();
});

test('long Task titles round trip on create/update, history, list, archive and restore', async () => {
  const f = fixture();
  for (const [index, title] of [
    'A'.repeat(301),
    'Б'.repeat(1000),
    '🙂'.repeat(5000),
    'Я'.repeat(10000),
  ].entries()) {
    const args = { kind: 'Task', title, mutation_key: f.mutation(), data: { description: 'Preserved' } };
    const made = await f.call('create', args);
    okay(made);
    assert.equal(made.record.title, title);
    const replay = await f.call('create', args);
    assert.equal(replay.replayed, true);
    assert.deepEqual(replay.record, made.record);
    const updatedTitle = title + ' ✓' + index;
    const updated = await f.update(made.record, { title: updatedTitle });
    assert.equal((await read(f, updated.id)).title, updatedTitle);
    const listed = await f.call('list', { kind: 'Task', query: ' ✓' + index, full: true });
    assert.equal(listed.items.find(r => r.id === updated.id).title, updatedTitle);
    const history = await f.call('history', { id: updated.id, limit: 1 });
    assert.equal(history.items[0].before.title, title);
    assert.equal(history.items[0].after.title, updatedTitle);
    const archive = await f.call('archive', { id: updated.id, expected_revision: updated.revision, mutation_key: f.mutation() });
    okay(archive);
    assert.equal(archive.record.title, updatedTitle);
    const restore = await f.call('restore', { id: updated.id, expected_revision: archive.record.revision, mutation_key: f.mutation() });
    okay(restore);
    assert.equal(restore.record.title, updatedTitle);
  }
  f.sqlite.close();
});

test('encoded byte budget preserves full history; invalid titles and other-kind limit remain enforced', async () => {
  const f = fixture();
  const title = 'a'.repeat(MAX_TASK_TITLE_JSON_BYTES - 2);
  assert.equal(bytes(JSON.stringify(title)), MAX_TASK_TITLE_JSON_BYTES);
  const task = await f.create('Task', title, { description: 'x'.repeat(8000) });
  const next = await f.update(task, { title: 'b' + title.slice(1) });
  const history = await f.call('history', { id: next.id, limit: 1 });
  okay(history);
  assert.equal(history.items[0].before.title, title);
  assert.equal(history.items[0].after.title, next.title);
  assert.ok(bytes(JSON.stringify(history.items)) < MAX_PAGE_BYTES);
  const n = count(f, 'lifeos_records');
  for (const invalid of ['', '   ', 'x\u0000y']) {
    expectError(await f.call('create', { kind: 'Task', title: invalid, mutation_key: f.mutation() }), 'INVALID_ARGUMENT');
  }
  // Multibyte and escaped characters count by encoded bytes, not JS length.
  for (const tooLong of [title + 'a', 'Д'.repeat(17000), '\\'.repeat(17000)]) {
    const result = await f.call('create', { kind: 'Task', title: tooLong, mutation_key: f.mutation() });
    expectError(result, 'LIMIT_EXCEEDED');
    assert.equal(result.error.field, 'title');
  }
  expectError(await f.call('create', { kind: 'Project', title: 'x'.repeat(301), mutation_key: f.mutation() }), 'INVALID_ARGUMENT');
  assert.equal(count(f, 'lifeos_records'), n);
  const project = await f.create('Project', 'Short project');
  expectError(await f.call('update', { id: project.id, expected_revision: project.revision, title: 'x'.repeat(301), mutation_key: f.mutation() }), 'INVALID_ARGUMENT');
  const update = await f.call('update', { id: next.id, expected_revision: next.revision, title: title + 'a', mutation_key: f.mutation() });
  expectError(update, 'LIMIT_EXCEEDED');
  assert.deepEqual(await read(f, next.id), next);
  assert.throws(() => f.sqlite.prepare('UPDATE lifeos_records SET title=? WHERE id=?').run('x'.repeat(301), project.id));
  assert.throws(() => f.sqlite.prepare('UPDATE lifeos_records SET title=? WHERE id=?').run(title + 'a', next.id));
  f.sqlite.close();
});

test('move_tree accepts long renamed root and preserves descendants and mutation replay', async () => {
  const f = fixture();
  const a = await f.create('Project', 'A');
  const b = await f.create('Project', 'B');
  const root = await f.create('Task', 'Root', {}, { project_id: a.id });
  const child = await f.create('Task', 'Child', { parent_id: root.id }, { project_id: a.id });
  const title = 'Ж'.repeat(5000);
  const args = { id: root.id, expected_revision: root.revision, mutation_key: f.mutation(), project_id: b.id, title };
  const result = await f.call('move_tree', args);
  okay(result);
  assert.equal((await read(f, root.id)).title, title);
  const movedChild = await read(f, child.id);
  assert.equal(movedChild.project_id, b.id);
  assert.equal(movedChild.data.parent_id, root.id);
  const replay = await f.call('move_tree', args);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.records, result.records);
  f.sqlite.close();
});
