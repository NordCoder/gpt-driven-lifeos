import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTasksBySection, buildTaskTree, childTaskDefaults, taskSortComparator } from './ui/entities/task/tree.mjs';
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

test('cycles with different sections and their descendants share a stable fallback group',()=>{
 const sections=[{id:'one',title:'One'},{id:'two',title:'Two'}];
 const a=task('a',{parent_id:'b',section_id:'one'});
 const b=task('b',{parent_id:'a',section_id:'two'});
 const c=task('c',{parent_id:'b'});
 for(const input of [[a,b,c],[c,b,a]]){
  const groups=groupTasksBySection(input,sections);
  assert.deepEqual(new Set(groups.get('one').rows.map(row=>row.id)),new Set(['a','b','c']));
  assert.equal(groups.get('two').rows.length,0);
  assert.equal(buildTaskTree(groups.get('one').rows).unrooted.length,3);
 }
});

test('archive or filter of a parent leaves children accessible and restoring regroups the tree',()=>{
 const parent=task('root',{section_id:'one'}),child=task('child',{parent_id:'root',section_id:'two'}),nested=task('nested',{parent_id:'child'});
 const sections=[{id:'one',title:'One'},{id:'two',title:'Two'}];
 const hidden=groupTasksBySection([child,nested],sections);
 assert.deepEqual(buildTaskTree(hidden.get('two').rows).roots,[child]);
 const restored=groupTasksBySection([parent,child,nested],sections);
 assert.deepEqual(restored.get('one').rows,[parent,child,nested]);
 assert.deepEqual(buildTaskTree(restored.get('one').rows).roots,[parent]);
});

test('visual sorting preserves sibling groups, manual order and stored records', () => {
  const root = task('root', { position: 100, priority: 'low' }, { title: 'Zulu' });
  const other = task('other', { position: 200, priority: 'high', due_date: '2027-01-02', scheduled_at: '2027-01-02T12:00:00Z' }, { title: 'Alpha' });
  const child = task('child', { parent_id: 'root', position: 1 }, { title: 'A child' });
  const rows = [root, child, other];
  const before = JSON.stringify(rows);
  for (const mode of ['title', 'priority', 'deadline', 'scheduled']) {
    const tree = buildTaskTree(rows, taskSortComparator(mode));
    assert.deepEqual(tree.roots, [other, root]);
    assert.deepEqual(tree.byParent.get('root'), [child]);
  }
  assert.deepEqual(buildTaskTree(rows).roots, [root, other]);
  assert.equal(JSON.stringify(rows), before);
});

test('a long imported chain can be grouped and traversed without recursion', () => {
  const count = 15_000;
  const rows = Array.from({ length: count }, (_, index) =>
    task(String(index), index ? { parent_id: String(index - 1) } : { section_id: 's' }),
  ).reverse();
  const grouped = groupTasksBySection(rows, [{ id: 's', title: 'Section' }]);
  const tree = buildTaskTree(grouped.get('s').rows);
  assert.deepEqual(tree.roots, [rows.at(-1)]);
  assert.deepEqual(tree.byParent.get(String(count - 2)), [rows[0]]);
  assert.deepEqual(tree.unrooted, []);
});

test('overlapping pages cannot place a task at two levels or in two sections', () => {
  const parent = task('parent', { section_id: 'new' });
  const older = task('child', { section_id: 'old' }, { revision: 1 });
  const newer = task('child', { parent_id: parent.id }, { revision: 2 });
  const sections = [{ id: 'old' }, { id: 'new' }];
  for (const rows of [[parent, newer, older], [parent, older, newer]]) {
    const grouped = groupTasksBySection(rows, sections);
    assert.deepEqual(grouped.get('old').rows, []);
    assert.deepEqual(grouped.get('new').rows, [parent, newer]);
    const tree = buildTaskTree(rows);
    assert.deepEqual(tree.roots, [parent]);
    assert.deepEqual(tree.byParent.get(parent.id), [newer]);
    assert.deepEqual(tree.unrooted, []);
  }
});
