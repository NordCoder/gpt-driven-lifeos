import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTasksBySection, buildTaskTree, childTaskDefaults } from './ui/entities/task/tree.mjs';
import { groupSubjectRecords } from './ui/pages/study/subject-groups.mjs';

const task = (id, data = {}, extra = {}) => ({ id, kind: 'Task', data, ...extra });

test('visible descendants inherit the section of their visible root', () => {
  const sections = [{ id: 's', title: 'Section' }];
  const root = task('a', { section_id: 's' });
  const child = task('b', { parent_id: 'a', section: 'legacy' });
  const orphan = task('c', { parent_id: 'missing' });
  const groups = groupTasksBySection([root, child, orphan], sections);
  assert.deepEqual(groups.get('s').rows, [root, child]);
  assert.deepEqual(groups.get('unsectioned').rows, [orphan]);
});

test('tree keeps orphaned and cyclic tasks visible', () => {
  const root = task('root');
  const orphan = task('orphan', { parent_id: 'missing' });
  const a = task('a', { parent_id: 'b' });
  const b = task('b', { parent_id: 'a' });
  const tree = buildTaskTree([root, orphan, a, b]);
  assert.deepEqual(tree.roots, [orphan, root]);
  assert.deepEqual(tree.unrooted, [a, b]);
});

test('new child inherits relations, not unrelated task fields', () => {
  assert.deepEqual(childTaskDefaults(task('p', {
    subject_id: 'subject', section_id: 'section', section: 'legacy', due_date: '2026-12-07',
  }, { area_id: 'area', project_id: 'project' })), {
    preserveScope: true, area_id: 'area', project_id: 'project',
    data: { parent_id: 'p', subject_id: 'subject', section_id: 'section', section: 'legacy' },
  });
});

test('study grouping excludes completed and cancelled tasks', () => {
  const active = task('a', { subject_id: 's', status: 'todo' });
  const note = { id: 'n', data: { subject_id: 's' } };
  const groups = groupSubjectRecords([active, task('b', { subject_id: 's', status: 'COMPLETED' }),
    task('c', { subject_id: 's', status: 'cancelled' }), task('d')], [note]);
  assert.deepEqual(groups.taskMap.get('s'), [active]);
  assert.deepEqual(groups.noteMap.get('s'), [note]);
});

test('new child of an unscoped parent must not inherit the browsing route', () => {
  assert.deepEqual(childTaskDefaults(task('parent')), {
    preserveScope: true, data: { parent_id: 'parent' },
  });
});
