import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  taskViewPreferences,
  updateTaskViewPreferences,
  taskStatusOptions,
} from './ui/features/task-sections/task-view-preferences.mjs';

test('project display preferences are independent and immutable', () => {
  const initial = new Map();
  const a = updateTaskViewPreferences(initial, 'a', { sort: 'title' });
  const b = updateTaskViewPreferences(a, 'b', { status: 'doing' });
  const c = updateTaskViewPreferences(b, 'a', { status: 'blocked' });
  assert.equal(initial.size, 0);
  assert.deepEqual(taskViewPreferences(a, 'a'), { sort: 'title', status: 'all' });
  assert.deepEqual(taskViewPreferences(c, 'a'), { sort: 'title', status: 'blocked' });
  assert.deepEqual(taskViewPreferences(c, 'b'), { sort: 'manual', status: 'doing' });
  assert.deepEqual(taskViewPreferences(c, 'other'), { sort: 'manual', status: 'all' });
  assert.equal(updateTaskViewPreferences(c, 'a', { sort: 'invalid' }), c);
  assert.equal(updateTaskViewPreferences(c, null, { sort: 'title' }), c);
});

test('project filter exposes loaded open statuses and a stale selection can be cleared', () => {
  const row = (status, archived_at = null) => ({ data: { status }, archived_at });
  const records = [row('doing'), row('todo'), row('doing'), row('done'), row('cancelled'), row('blocked', '2026-12-01')];
  assert.deepEqual(taskStatusOptions(records, 'blocked'), [
    { value: 'all', label: 'All statuses' },
    { value: 'blocked', label: 'blocked (no loaded tasks)' },
    { value: 'doing', label: 'doing' },
    { value: 'todo', label: 'todo' },
  ]);
  assert.deepEqual(taskStatusOptions([]), [{ value: 'all', label: 'All statuses' }]);
});
