import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskWriteRequest } from './ui/features/task-editor/model/task-write-request.mjs';

const record = {
  id: 'existing',
  revision: 4,
  project_id: 'p',
  title: 'Old name',
  data: { priority: 'normal', status: 'todo' },
};
const values = {
  title: 'New name',
  data: { priority: 'high', status: 'todo' },
  area_id: null,
  project_id: null,
  keepAdding: true,
  descriptionChanged: true,
};
const identity = { id: record.id, expected_revision: 4, mutation_key: 'key' };
const key = () => 'key';

test('creation resets explicit destinations and keeps defaults only for omitted values', () => {
  const defaults = { area_id: 'area', project_id: 'project', inlineScope: 'draft' };
  const expected = { kind: 'Task', data: values.data, title: values.title, mutation_key: 'key' };
  assert.deepEqual(taskWriteRequest({ defaults }, values, key), { op: 'create', args: expected });
  const inherited = taskWriteRequest({ defaults }, { title: values.title, data: values.data }, key);
  assert.deepEqual(inherited.args, { ...expected, area_id: 'area', project_id: 'project' });
});

test('inline edit and property edit share the revision and never send presentation flags', () => {
  const full = {
    ...identity,
    title: values.title,
    data: values.data,
    area_id: null,
    project_id: null,
  };
  assert.deepEqual(taskWriteRequest({ record }, values, key), { op: 'update', args: full });
  assert.deepEqual(taskWriteRequest({ record, field: 'priority' }, values, key), {
    op: 'update',
    args: { ...identity, data: { priority: 'high' } },
  });
  const move = { ...values, moveTree: true };
  assert.deepEqual(taskWriteRequest({ record }, move, key), { op: 'move_tree', args: full });
  assert.deepEqual(taskWriteRequest({ record, field: 'project' }, move, key), {
    op: 'move_tree',
    args: { ...identity, project_id: null },
  });
});

test('unchanged fields and rejected completion never allocate a mutation key', () => {
  const fail = () => assert.fail('Unexpected write');
  assert.equal(taskWriteRequest({ record, field: 'title' }, record, fail), null);
  assert.match(taskWriteRequest({}, { ...values, title: ' ' }, fail).error, /name/);
  for (const status of ['done', 'COMPLETED']) {
    const done = { ...values, data: { status } };
    for (const source of [{}, { record }, { record, field: 'status' }]) {
      assert.match(taskWriteRequest(source, done, fail).error, /circle/);
    }
    const completed = { ...record, data: { status } };
    assert.equal(taskWriteRequest({ record: completed }, done, key).op, 'update');
  }
});
