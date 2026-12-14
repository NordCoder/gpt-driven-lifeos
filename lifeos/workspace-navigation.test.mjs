import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNavigationCatalog } from './ui/features/workspace-navigation/catalog.mjs';
import { searchRecords } from './ui/features/workspace-search/search-model.mjs';
import { filterTasks } from './ui/features/task-filters/filter-model.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';
import { validateData } from './schema.mjs';

const record = (kind, id, fields = {}) => ({ kind, id, title: id, data: {}, ...fields });

test('catalog retains independent projects and resolves goal area without rewriting records', () => {
  const Area = [record('Area', 'area')];
  const Goal = [record('Goal', 'goal', { area_id: 'area' })];
  const Project = [
    record('Project', 'linked', { data: { goal_id: 'goal', favorite: true } }),
    record('Project', 'independent'),
    record('Project', 'archived', { archived_at: 'date', data: { favorite: true } }),
  ];
  const result = buildNavigationCatalog({ Area, Goal, Project });
  assert.deepEqual(result.areas[0].projects.map((item) => item.id), ['linked']);
  assert.deepEqual(result.standaloneProjects.map((item) => item.id), ['independent']);
  assert.deepEqual(result.favorites.map((item) => item.id), ['linked']);
  assert.equal(Project[0].area_id, undefined);
});

test('search combines case-insensitive title, metadata and label tokens', () => {
  const records = {
    Task: [
      record('Task', 'one', { title: 'SQL queries', data: { labels: 'Study, backend' } }),
      record('Task', 'two', { title: 'Study guide', archived_at: 'date' }),
    ],
    Project: [record('Project', 'three', { title: 'Study project' })],
  };
  assert.deepEqual(searchRecords(records, 'sql STUDY').map((item) => item.id), ['one']);
  assert.deepEqual(searchRecords(records, 'study').map((item) => item.id), ['three', 'one']);
  assert.deepEqual(searchRecords(records, ''), []);
});

test('filters compose exact label and owner with real deadline, not scheduled date', () => {
  const tasks = [
    record('Task', 'legacy', { area_id: 'area', data: { labels: 'study', due_date: '2020-01-01' } }),
    record('Task', 'project', { project_id: 'p', data: { labels: 'study', due_date: '2020-01-01' } }),
    record('Task', 'scheduled', { data: { labels: 'study', scheduled_at: '2020-01-01T10:00:00Z' } }),
    record('Task', 'done', { data: { status: 'done', labels: 'study', due_date: '2020-01-01' } }),
  ];
  const criteria = { mode: 'overdue', label: 'study', today: '2026-12-07' };
  assert.deepEqual(filterTasks(tasks, { ...criteria, project: 'no-project' }).map((item) => item.id), ['legacy']);
  const unassigned = record('Task', 'unassigned', { data: { labels: 'study', due_date: '2020-01-01' } });
  assert.deepEqual(filterTasks([...tasks, unassigned], { ...criteria, project: 'inbox' }), [unassigned]);
  assert.deepEqual(filterTasks(tasks, { label: 'stud', today: '2026-12-07' }), []);
});

test('new projects inherit goal context and favorite is an additive validated boolean', () => {
  const goal = record('Goal', 'g', { area_id: 'a' });
  assert.deepEqual(resolveEditorContext({ kind: 'Project', active: 'goal:g', selectedGoal: goal }).defaults, { area_id: 'a', data: { goal_id: 'g' } });
  for (const kind of ['Area', 'Goal', 'Project']) {
    assert.equal(JSON.parse(validateData(kind, { favorite: true }).encoded).favorite, true);
    assert.throws(() => validateData(kind, { favorite: 'yes' }));
  }
});

test('catalog retains independent goals and goals whose owning area is unavailable', () => {
  const Area = [record('Area', 'area'), record('Area', 'archived-area', { archived_at: 'date' })];
  const Goal = [
    record('Goal', 'linked', { area_id: 'area' }),
    record('Goal', 'independent'),
    record('Goal', 'orphan', { area_id: 'archived-area' }),
    record('Goal', 'archived', { archived_at: 'date' }),
    record('Goal', 'completed', { data: { status: 'completed' } }),
  ];
  const result = buildNavigationCatalog({ Area, Goal });
  assert.deepEqual(result.areas[0].goals.map((item) => item.id), ['linked']);
  assert.deepEqual(result.standaloneGoals.map((item) => item.id), ['independent', 'orphan']);
  assert.equal(Goal[2].area_id, 'archived-area');
});
