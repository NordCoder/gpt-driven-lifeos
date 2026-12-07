import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterUnscheduled, groupUnscheduled, selectedUnscheduled } from './ui/pages/week/week-model.mjs';

const tasks = [
  { id: 'a', title: 'Read SQL', project_id: 'p', data: { due_date: '2026-12-09' } },
  { id: 'b', title: 'Read notes', data: {} },
  { id: 'c', title: 'Gym', project_id: 'missing', data: {} },
];

test('pool search and project filter compose without moving any deadline', () => {
  assert.deepEqual(filterUnscheduled(tasks, 'p', 'sql'), [tasks[0]]);
  assert.deepEqual(filterUnscheduled(tasks, 'inbox', 'read'), [tasks[1]]);
  assert.deepEqual(filterUnscheduled(tasks, 'p', 'gym'), []);
  assert.equal(tasks[0].data.due_date, '2026-12-09');
});

test('pool groups by stable project identity and excludes pending moves from selection', () => {
  const groups = groupUnscheduled(tasks, [{ id: 'p', title: 'Study' }]);
  assert.equal(groups[0].key, 'inbox');
  assert.equal(groups.find((group) => group.key === 'p').title, 'Study');
  assert.equal(groups.find((group) => group.key === 'missing').title, 'Unavailable project');
  assert.deepEqual(
    selectedUnscheduled(tasks, new Set(['a', 'b', 'c']), new Map([['a', {}]]), new Set(['c'])),
    [tasks[1]],
  );
});
