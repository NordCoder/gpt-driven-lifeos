import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteScopeOf, noteScopeSource, noteDefaults } from './domain/journal.mjs';
import { fixture, expectError } from './test-fixture.mjs';

test('primary note scope preserves legacy references, with no migration or duplicate membership', async () => {
  const f = fixture();
  const area = await f.create('Area', 'Area');
  const project = await f.create('Project', 'Project', {}, { area_id: area.id });
  const collection = await f.create('Collection', 'Subjects', {
    fields: [{ key: 'name', label: 'Name', type: 'text' }],
  }, { area_id: area.id });
  const subject = await f.create('CollectionRecord', 'Subject', { name: 'Subject' }, {
    collection_id: collection.id,
    area_id: area.id,
  });
  const task = await f.create('Task', 'Task', { subject_id: subject.id }, {
    area_id: area.id, project_id: project.id,
  });
  const data = { date: '2026-12-13', body: 'Markdown **unchanged**', folder: 'Same folder', tags: 'study' };
  const journal = await f.create('JournalEntry', 'Journal', data);
  const areaNote = await f.create('JournalEntry', 'Area note', data, { area_id: area.id });
  const projectNote = await f.create('JournalEntry', 'Project note', data, {
    area_id: area.id, project_id: project.id,
  });
  const subjectNote = await f.create('JournalEntry', 'Subject note', { ...data, subject_id: subject.id }, {
    area_id: area.id, project_id: project.id,
  });
  const taskNote = await f.create('JournalEntry', 'Task note', {
    ...data, subject_id: subject.id, task_id: task.id,
  }, { area_id: area.id, project_id: project.id });
  const cases = [
    ['journal', null, journal],
    ['area', area.id, areaNote],
    ['project', project.id, projectNote],
    ['subject', subject.id, subjectNote],
    ['task', task.id, taskNote],
  ];
  for (const [type, ownerId, record] of cases) {
    assert.deepEqual(noteScopeOf(record), { type, ownerId });
    const result = await f.call('list', { ...noteScopeSource(type, ownerId), full: true, limit: 1 });
    assert.equal(result.status, 'ok', JSON.stringify(result));
    assert.deepEqual(result.items, [record]);
    assert.equal(result.next_cursor, null);
    assert.deepEqual(await f.call('get', { id: record.id }).then(r => r.record), record);
  }
  assert.equal(noteScopeOf(task), null);
  const legacy = await f.call('list', { kind: 'JournalEntry', area_id: area.id, full: true });
  assert.deepEqual(new Set(legacy.items.map(r => r.id)), new Set([areaNote.id, projectNote.id, subjectNote.id, taskNote.id]));

  const another = await f.create('JournalEntry', 'Another diary', data);
  const first = await f.call('list', { ...noteScopeSource('journal'), full: true, limit: 1 });
  assert.ok(first.next_cursor);
  const second = await f.call('list', { ...noteScopeSource('journal'), full: true, limit: 1, cursor: first.next_cursor });
  assert.equal(second.next_cursor, null);
  assert.deepEqual(new Set([...first.items, ...second.items].map(r => r.id)), new Set([journal.id, another.id]));

  const moved = await f.update(projectNote, { data: { task_id: task.id } });
  assert.deepEqual(noteScopeOf(moved), { type: 'task', ownerId: task.id });
  assert.equal(moved.id, projectNote.id);
  assert.equal(moved.data.body, projectNote.data.body);
  const oldSpace = await f.call('list', { ...noteScopeSource('project', project.id), full: true });
  assert.deepEqual(oldSpace.items, []);
  const archived = await f.call('archive', { id: task.id, expected_revision: task.revision, mutation_key: f.mutation() });
  assert.equal(archived.status, 'ok');
  const retained = await f.call('list', { ...noteScopeSource('task', task.id), full: true });
  assert.deepEqual(new Set(retained.items.map(r => r.id)), new Set([taskNote.id, moved.id]));
  assert.deepEqual(noteScopeOf(taskNote), { type: 'task', ownerId: task.id });
});

test('scoped list rejects malformed and wrong-kind owners without changing legacy list calls', async () => {
  const f = fixture();
  const area = await f.create('Area', 'Area');
  for (const args of [
    { kind: 'Task', note_scope: 'journal' },
    { kind: 'JournalEntry', note_scope: 'unknown' },
    { kind: 'JournalEntry', note_scope: 'task' },
    { kind: 'JournalEntry', note_scope: 'journal', note_owner_id: area.id },
    { kind: 'JournalEntry', note_owner_id: area.id },
    { kind: 'JournalEntry', note_scope: 'task', note_owner_id: 'invalid' },
  ]) expectError(await f.call('list', args), 'INVALID_ARGUMENT');
  expectError(await f.call('list', { ...noteScopeSource('project', area.id) }), 'INVALID_REFERENCE');
  expectError(await f.call('list', { ...noteScopeSource('task', 'los_'+'0'.repeat(32)) }), 'INVALID_REFERENCE');
  assert.deepEqual(noteDefaults('journal'), {});
  assert.deepEqual(noteDefaults('area', area.id), { area_id: area.id });
  assert.deepEqual(noteDefaults('task', area.id), { data: { task_id: area.id } });
  assert.throws(() => noteDefaults('journal', area.id), TypeError);
  assert.throws(() => noteScopeSource('project', null), TypeError);
});
