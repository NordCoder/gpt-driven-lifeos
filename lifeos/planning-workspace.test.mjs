import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskLists } from './domain/task-lists.mjs';
import { normalizeFilter } from './ui/features/task-filters/saved-filters.mjs';
import { filterTasks } from './ui/features/task-filters/filter-model.mjs';
import { selectInbox } from './ui/pages/inbox/inbox-model.mjs';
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

test('Inbox excludes independent lists, areas and subjects in Week and saved filters', () => {
  const inbox = tasks[1];
  const scoped = [
    ...taskLists.map(({ id }) => ({ ...inbox, id, area_id: id })),
    { ...inbox, id: 'a', area_id: 'school' },
    { ...inbox, id: 'b2', data: { subject_id: 'math' } },
  ];
  const records = [...scoped, inbox, ...tasks.filter((task) => task.project_id)];
  assert.deepEqual(selectInbox({ Task: records }).tasks, [inbox]);
  assert.deepEqual(filterTasks(records, { project: 'inbox' }), [inbox]);
  assert.deepEqual(filterUnscheduled(records, 'inbox'), [inbox]);
  const unsorted = normalizeFilter({ project: 'no-project' });
  assert.deepEqual(filterTasks(records, unsorted), [...scoped, inbox]);
  assert.deepEqual(filterUnscheduled(records, unsorted.project), [...scoped, inbox]);
  const groups = groupUnscheduled(records, [], [{ id: 'school', title: 'School' }]);
  assert.deepEqual(groups[0].tasks, [inbox]);
  for (const [index, title] of ['Reminders', 'Shopping list', 'School', 'Subject'].entries()) {
    assert.deepEqual(groups.find((group) => group.title === title)?.tasks, [scoped[index]]);
  }
  assert.equal(groups.flatMap((group) => group.tasks).length, records.length);
});
