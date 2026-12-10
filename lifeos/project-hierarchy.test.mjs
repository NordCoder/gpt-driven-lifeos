import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, count, expectError } from './test-fixture.mjs';

const read = async (f, id) => (await f.call('get', { id })).record;
const change = (f, project, project_id) => ({
  id: project.id,
  expected_revision: project.revision,
  mutation_key: f.mutation(),
  project_id,
});

test('project links use existing columns and reparenting preserves every descendant and task', async () => {
  const f = fixture();
  const a = await f.create('Area', 'Area A');
  const b = await f.create('Area', 'Area B');
  const root = await f.create('Project', 'Root', {}, { area_id: a.id });
  const destination = await f.create('Project', 'Destination', {}, { area_id: b.id });
  const child = await f.create('Project', 'Child', {}, { area_id: a.id, project_id: root.id });
  const grand = await f.create('Project', 'Grandchild', {}, { project_id: child.id });
  const own = await f.create('Task', 'Own', {}, { project_id: root.id });
  const nested = await f.create('Task', 'Nested', {}, { project_id: child.id, area_id: a.id });
  const list = async (kind, project_id) =>
    (await f.call('list', { kind, project_id, full: true })).items.map((item) => item.id);
  assert.deepEqual(await list('Project', root.id), [child.id]);
  assert.deepEqual(await list('Task', root.id), [own.id]);
  assert.deepEqual(await list('Task', child.id), [nested.id]);
  const args = change(f, child, destination.id);
  const moved = await f.call('update', args);
  assert.equal(moved.status, 'ok');
  assert.equal(moved.record.project_id, destination.id);
  assert.equal(moved.record.area_id, a.id);
  for (const original of [root, destination, grand, own, nested])
    assert.deepEqual(await read(f, original.id), original);
  const replay = await f.call('update', args);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.record, moved.record);
  const detached = await f.update(moved.record, { project_id: null });
  assert.equal(detached.project_id, null);
  assert.deepEqual(await read(f, grand.id), grand);
  f.sqlite.close();
});

test('self links, descendants, non-project and unavailable parents are rejected', async () => {
  const f = fixture();
  const root = await f.create('Project', 'Root');
  const child = await f.create('Project', 'Child', {}, { project_id: root.id });
  const grand = await f.create('Project', 'Grandchild', {}, { project_id: child.id });
  const task = await f.create('Task', 'Not a project');
  const completed = await f.create('Project', 'Completed', { status: 'completed' });
  const archived = await f.create('Project', 'Archived');
  await f.call('archive', { id: archived.id, expected_revision: archived.revision, mutation_key: f.mutation() });
  const changes = count(f, 'lifeos_changes');
  for (const parent of [root, child, grand, task, completed, archived])
    expectError(await f.call('update', change(f, root, parent.id)), 'INVALID_REFERENCE');
  expectError(await f.call('create', { kind: 'Project', title: 'Invalid', project_id: archived.id, mutation_key: f.mutation() }), 'INVALID_REFERENCE');
  assert.equal(count(f, 'lifeos_changes'), changes);
  assert.deepEqual(await read(f, root.id), root);
  f.sqlite.close();
});

test('concurrent opposite reparentings cannot create a cycle or reserve a failed mutation key', async () => {
  const f = fixture();
  const a = await f.create('Project', 'A');
  const b = await f.create('Project', 'B');
  const initial = count(f, 'lifeos_mutation_keys');
  let reached = 0;
  let release;
  const barrier = new Promise((resolve) => { release = resolve; });
  f.fault.beforeBatch = async () => {
    if (++reached === 2) release();
    await barrier;
  };
  const args = [change(f, a, b.id), change(f, b, a.id)];
  const results = await Promise.all(args.map((arg) => f.call('update', arg)));
  delete f.fault.beforeBatch;
  assert.equal(results.filter((result) => result.status === 'ok').length, 1);
  expectError(results.find((result) => result.status === 'error'), 'INVALID_REFERENCE');
  assert.equal(count(f, 'lifeos_mutation_keys'), initial + 1);
  const current = await Promise.all([read(f, a.id), read(f, b.id)]);
  assert.equal(current.filter((record) => record.project_id === null).length, 1);
  const loser = results.findIndex((result) => result.status === 'error');
  const winner = 1 - loser;
  await f.update(current[winner], { project_id: null });
  const retried = await f.call('update', args[loser]);
  assert.equal(retried.status, 'ok');
  assert.equal(retried.replayed, false);
  f.sqlite.close();
});

test('archiving a parent keeps child links editable; restoring it does not rewrite children', async () => {
  const f = fixture();
  const parent = await f.create('Project', 'Parent');
  const child = await f.create('Project', 'Child', {}, { project_id: parent.id });
  const task = await f.create('Task', 'Task', {}, { project_id: child.id });
  const archived = await f.call('archive', { id: parent.id, expected_revision: parent.revision, mutation_key: f.mutation() });
  assert.equal(archived.status, 'ok');
  assert.deepEqual(await read(f, child.id), child);
  const updated = await f.update(child, { title: 'Still available' });
  assert.equal(updated.project_id, parent.id);
  const restored = await f.call('restore', { id: parent.id, expected_revision: archived.record.revision, mutation_key: f.mutation() });
  assert.equal(restored.status, 'ok');
  assert.deepEqual(await read(f, child.id), updated);
  assert.deepEqual(await read(f, task.id), task);
  f.sqlite.close();
});
