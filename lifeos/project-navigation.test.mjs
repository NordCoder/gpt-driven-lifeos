import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNavigationCatalog } from './ui/features/workspace-navigation/catalog.mjs';
import { projectAncestors, projectNavigationPath, projectParentOptions } from './ui/features/workspace-navigation/project-tree.mjs';
import { workspaceHeading } from './ui/app/model/workspace-heading.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';

const project = (id, fields = {}) => ({ id, kind: 'Project', title: id, data: {}, ...fields });
const flatten = (nodes) => nodes.flatMap((node) => [node.id, ...flatten(node.children)]);

test('tree contains each available project exactly once across areas and independent roots', () => {
  const Area = [{ id: 'a', title: 'Area A', kind: 'Area', data: {} }, { id: 'b', title: 'Area B', kind: 'Area', data: {} }];
  const root = project('root', { area_id: 'a' });
  const child = project('child', { project_id: 'root', area_id: 'b', data: { favorite: true } });
  const grand = project('grand', { project_id: 'child' });
  const independent = project('independent');
  const records = { Area, Project: [root, child, grand, independent] };
  const tree = buildNavigationCatalog(records);
  assert.deepEqual(flatten(tree.areas[0].projects), ['root', 'child', 'grand']);
  assert.deepEqual(tree.areas[1].projects, []);
  assert.deepEqual(flatten(tree.standaloneProjects), ['independent']);
  assert.deepEqual(tree.favorites.map((record) => record.id), ['child']);
  assert.deepEqual(projectNavigationPath(tree, 'grand'), { group: 'areas', ancestors: ['a', 'root', 'child'] });
  assert.deepEqual(projectAncestors(grand, records.Project).map((record) => record.id), ['root', 'child']);
  const heading = workspaceHeading({ active: 'project:grand', loadedView: 'project:grand', selectedProject: grand }, { records });
  assert.deepEqual(heading.parents.map((item) => item.route), ['area:a', 'project:root', 'project:child']);
  assert.equal(child.area_id, 'b');
  assert.equal(Object.hasOwn(child, 'children'), false);
});

test('archived, missing and cyclic parents never hide descendants or duplicate projects', () => {
  const Project = [
    project('archived', { archived_at: 'date' }),
    project('orphan', { project_id: 'archived' }),
    project('missing', { project_id: 'absent' }),
    project('a', { project_id: 'b' }),
    project('b', { project_id: 'a' }),
    project('c', { project_id: 'b' }),
  ];
  const tree = buildNavigationCatalog({ Project });
  assert.deepEqual(flatten(tree.standaloneProjects).sort(), ['a', 'b', 'c', 'missing', 'orphan']);
  const repaired = Project.map((record) => record.id === 'archived' ? { ...record, archived_at: null } : record);
  const restored = buildNavigationCatalog({ Project: repaired });
  assert.deepEqual(restored.standaloneProjects.find((record) => record.id === 'archived').children.map((record) => record.id), ['orphan']);
  assert.equal(projectNavigationPath(tree, 'absent'), null);
});

test('parent chooser excludes descendants and corrupt chains, disambiguates names by path', () => {
  const root = project('root');
  const child = project('child', { project_id: 'root' });
  const grand = project('grand', { project_id: 'child' });
  const other = project('other', { title: 'Other' });
  const duplicate = project('duplicate', { title: 'child', project_id: 'other' });
  const archived = project('archived', { archived_at: 'date' });
  const cycle = project('cycle', { project_id: 'cycle' });
  const options = projectParentOptions([root, child, grand, other, duplicate, archived, cycle], 'root');
  assert.deepEqual(options.map((record) => record.id).sort(), ['duplicate', 'other']);
  assert.equal(options.find((record) => record.id === 'duplicate').title, 'Other / child');
});

test('explicit subproject creation inherits scope without making ordinary project creation nested', () => {
  const selectedProject = project('p', { area_id: 'a', data: { goal_id: 'g' } });
  const origin = { kind: 'Project', active: 'project:p', selectedProject };
  assert.deepEqual(resolveEditorContext({ ...origin, defaults: { project_id: 'p' } }).defaults, {
    project_id: 'p', area_id: 'a', data: { goal_id: 'g' },
  });
  assert.deepEqual(resolveEditorContext(origin).defaults, {});
  assert.deepEqual(resolveEditorContext({ ...origin, defaults: { project_id: 'p', area_id: null, data: { goal_id: null } } }).defaults, {
    project_id: 'p', area_id: null, data: { goal_id: null },
  });
});
