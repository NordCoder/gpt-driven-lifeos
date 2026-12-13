import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError, count } from './test-fixture.mjs';

function move(f, task, parent, position = 10, siblings = []) {
  return {
    id: task.id,
    expected_revision: task.revision,
    mutation_key: f.mutation(),
    data: {
      parent_id: parent?.id ?? null,
      position,
      section_id: parent?.data.section_id ?? null,
      section: null,
    },
    sibling_positions: siblings.map(([row, rank]) => ({
      id: row.id,
      expected_revision: row.revision,
      position: rank,
    })),
  };
}

test('hierarchy drag nests a subtree, rebalances siblings, changes parent and promotes with replay', async () => {
  const f = fixture();
  const section = await f.create('Section', 'Work', { scope_type: 'global' });
  const a = await f.create('Task', 'A', { section_id: section.id });
  const b = await f.create('Task', 'B');
  const sibling = await f.create('Task', 'Sibling', { parent_id: a.id, section_id: section.id });
  const root = await f.create('Task', 'Moving');
  const child = await f.create('Task', 'Child', { parent_id: root.id, status: 'done' });
  const args = move(f, root, a, 10, [[sibling, 20]]);
  f.fault.afterCommit = true;
  const result = await f.call('move_tree', args);
  f.fault.afterCommit = false;
  assert.equal(result.status, 'ok', JSON.stringify(result));
  const [nested, movedChild, ranked] = result.records;
  assert.equal(nested.data.parent_id, a.id);
  assert.equal(movedChild.data.parent_id, root.id);
  assert.equal(movedChild.data.status, 'done');
  assert.equal(movedChild.data.section_id, section.id);
  assert.equal(ranked.id, sibling.id);
  assert.equal(ranked.data.position, 20);
  assert.equal(nested.data.position, 10);
  const replay = await f.call('move_tree', args);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.records, result.records);
  expectError(
    await f.call('move_tree', { ...args, sibling_positions: [] }),
    'IDEMPOTENCY_CONFLICT',
  );
  expectError(await f.call('move_tree', move(f, root, b)), 'REVISION_CONFLICT');
  const reordered = await f.call('move_tree', move(f, nested, a, 30));
  assert.equal(reordered.records[0].data.position, 30);
  const changed = await f.call('move_tree', move(f, reordered.records[0], b));
  assert.equal(changed.records[0].data.parent_id, b.id);
  assert.equal(changed.records[1].data.section_id, null);
  const promoted = await f.call('move_tree', move(f, changed.records[0], null));
  assert.equal(promoted.records[0].data.parent_id, null);
  assert.equal((await f.call('get', { id: child.id })).record.data.parent_id, root.id);
});

test('hierarchy drag rejects cycles, foreign scopes, unrelated rank edits and invalid positions', async () => {
  const f = fixture();
  const root = await f.create('Task', 'Root');
  const child = await f.create('Task', 'Child', { parent_id: root.id });
  const nested = await f.create('Task', 'Nested', { parent_id: child.id });
  const project = await f.create('Project', 'Project');
  const area = await f.create('Area', 'Area');
  const section = await f.create('Section', 'Section', { scope_type: 'global' });
  const sectionParent = await f.create('Task', 'Section parent', { section_id: section.id });
  const other = await f.create('Task', 'Other');
  for (const parent of [
    root,
    nested,
    await f.create('Task', 'Project task', {}, { project_id: project.id }),
    await f.create('Task', 'Area task', {}, { area_id: area.id }),
    await f.create('Task', 'Done', { status: 'done' }),
  ]) {
    expectError(await f.call('move_tree', move(f, root, parent)), 'INVALID_REFERENCE');
  }
  expectError(
    await f.call('move_tree', {
      ...move(f, root, other),
      data: { parent_id: sectionParent.id, position: 10 },
    }),
    'INVALID_REFERENCE',
  );
  expectError(
    await f.call('move_tree', move(f, child, other, 5, [[root, 10]])),
    'INVALID_REFERENCE',
  );
  expectError(await f.call('move_tree', move(f, root, other, 1000001)), 'INVALID_ARGUMENT');
  expectError(
    await f.call('move_tree', move(f, root, other, 5, [[child, 10]])),
    'INVALID_ARGUMENT',
  );
  assert.equal(count(f, 'lifeos_change_groups'), 0);
});

for (const race of ['ancestor', 'sibling', 'parent']) {
  test('hierarchy drag rolls back concurrent ' + race + ' change', async () => {
    const f = fixture();
    const root = await f.create('Task', 'Root');
    const ancestor = await f.create('Task', 'Ancestor');
    const parent = await f.create('Task', 'Parent', { parent_id: ancestor.id });
    const sibling = await f.create('Task', 'Sibling', { parent_id: parent.id });
    const args = move(f, root, parent, 10, [[sibling, 20]]);
    f.fault.beforeBatch = async () => {
      f.fault.beforeBatch = null;
      if (race === 'ancestor') await f.update(ancestor, { data: { parent_id: root.id } });
      else await f.update(race === 'parent' ? parent : sibling, { title: 'Concurrent edit' });
    };
    expectError(await f.call('move_tree', args), 'OUTCOME_UNKNOWN');
    assert.deepEqual((await f.call('get', { id: root.id })).record, root);
    assert.equal((await f.call('get', { id: sibling.id })).record.data.position, undefined);
    assert.equal(count(f, 'lifeos_change_groups'), 0);
  });
}
