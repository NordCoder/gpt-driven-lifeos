import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workspaceHeading } from './ui/app/model/workspace-heading.mjs';

test('workspace heading uses only confirmed current-route record and preserves parent navigation', () => {
  const active = 'project:p';
  const workspace = {
    active, loadedView: active,
    selectedProject: { id: 'p', title: 'Database', data: { goal_id: 'g' } },
  };
  const catalog = { records: {
    Area: [{ id: 'a', title: 'Study' }],
    Goal: [{ id: 'g', title: 'Semester', area_id: 'a' }],
  } };
  assert.deepEqual(workspaceHeading(workspace, catalog), {
    title: 'Database',
    parents: [{ title: 'Study', route: 'area:a' }, { title: 'Semester', route: 'goal:g' }],
  });
  assert.deepEqual(workspaceHeading({ ...workspace, loadedView: 'home' }, catalog), {
    title: 'Project', parents: [],
  });
  assert.equal(workspaceHeading({ ...workspace, error: 'offline' }, catalog).title, 'Project');
  assert.equal(workspaceHeading({ ...workspace, selectedProject: { id: 'other', title: 'Old' } }, catalog).title, 'Project');
});

test('custom Overview uses page title, standard Overview retains route label', () => {
  const home = { active: 'home', loadedView: 'home' };
  assert.equal(workspaceHeading(home).title, 'Overview');
  assert.equal(workspaceHeading({ ...home, dashboard: { page: { title: 'My dashboard' } } }).title, 'My dashboard');
});

test('loading headers use the exact catalog entry and then its verified route response', () => {
  for (const kind of ['Area', 'Project']) {
    const active = kind.toLowerCase() + ':new';
    const current = { kind, id: 'new', title: 'Math', data: { icon: 'book-open', color: 'blue' } };
    const catalog = { records: { [kind]: [current] } };
    const workspace = { active, loadedView: null, loading: true };
    assert.deepEqual(workspaceHeading(workspace), { title: '', parents: [], pending: true });
    assert.equal(workspaceHeading(workspace, catalog).title, 'Math');
    assert.equal(workspaceHeading(workspace, catalog).appearance.icon, 'book-open');
    const changed = { ...current, title: 'Algebra' };
    assert.equal(workspaceHeading({ ...workspace, headingRecord: changed }, catalog).title, 'Algebra');
    for (const invalid of [{ id: 'old' }, { kind: 'Goal' }, { archived_at: 'yesterday' }]) {
      assert.equal(workspaceHeading({ ...workspace, headingRecord: { ...changed, ...invalid } }).pending, true);
    }
    assert.equal(workspaceHeading({ ...workspace, error: 'NOT_FOUND' }, catalog).title, kind);
  }
});
