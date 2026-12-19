import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, count, expectError } from './test-fixture.mjs';
import { validateData } from './schema.mjs';
import {
  APPEARANCE_ICONS,
  APPEARANCE_COLORS,
  recordAppearance,
} from './domain/appearance.mjs';
import { appearanceGlyph, iconGroups } from './ui/shared/ui/record-icons.mjs';
import { taskDestination } from './ui/entities/task/presentation.mjs';
import { workspaceHeading } from './ui/app/model/workspace-heading.mjs';
import { buildNavigationCatalog } from './ui/features/workspace-navigation/catalog.mjs';

test('allowlisted icons and colors are shared by both record kinds; no arbitrary CSS or markup', () => {
  for (const kind of ['Project', 'Area']) {
    assert.equal(new Set(APPEARANCE_ICONS).size, 144);
    assert.equal(new Set(APPEARANCE_COLORS).size, 9);
    for (const icon of APPEARANCE_ICONS) validateData(kind, { icon });
    for (const color of APPEARANCE_COLORS) validateData(kind, { color });
    validateData(kind, { icon: null, color: null });
    for (const bad of [{ icon: '<svg/>' }, { icon: 'constructor' }, { color: 'url(https://example.invalid)' }, { color: '#ffffff' }, { color: 123 }])
      assert.throws(() => validateData(kind, bad), { lifeosCode: 'INVALID_ARGUMENT' });
  }
  assert.throws(() => validateData('Task', { icon: 'code' }), { lifeosCode: 'INVALID_ARGUMENT' });
});

test('the icon catalog covers every stored key once and searches Russian and English', () => {
  const keys = (q) => iconGroups(q).flatMap((group) => group.icons.map((entry) => entry.icon));
  assert.deepEqual(keys(''), APPEARANCE_ICONS);
  for (const id of APPEARANCE_ICONS) assert.ok(appearanceGlyph(id), id);
  for (const unknown of ['__proto__', 'constructor', '<svg>', 'unknown']) assert.equal(appearanceGlyph(unknown), null);
  assert.deepEqual(keys('  КОПИЛКА  '), ['piggy-bank']);
  assert.ok(keys('учёба').includes('graduation-cap'));
  assert.ok(keys('book open').includes('book-open'));
  assert.deepEqual(keys('no-match-at-all'), []);
});

test('legacy defaults and invalid imported values fall back without introducing new data', () => {
  const project = { kind: 'Project', data: {} };
  const area = { kind: 'Area', data: {} };
  assert.equal(recordAppearance(project), null);
  assert.equal(recordAppearance(area), null);
  assert.equal(recordAppearance({ ...project, data: { icon: 'toString', color: 'var(--bad)' } }), null);
  assert.deepEqual(recordAppearance({ ...project, data: { icon: 'code' } }), { icon: 'code', color: 'neutral' });
  assert.deepEqual(recordAppearance({ ...area, data: { color: 'green' } }), { icon: 'layers', color: 'green' });
  assert.equal(recordAppearance({ kind: 'Task', data: { icon: 'code', color: 'blue' } }), null);
  assert.deepEqual(project.data, {});
});

test('appearance follows record across navigation, headings and task destination metadata', () => {
  const area = { id: 'a', title: 'Area', kind: 'Area', data: { icon: 'book-open', color: 'blue' } };
  const project = { id: 'p', title: 'Project', kind: 'Project', area_id: 'a', data: { icon: 'code', color: 'green', favorite: true } };
  const records = { Area: [area], Project: [project] };
  const nav = buildNavigationCatalog(records);
  assert.deepEqual(recordAppearance(nav.areas[0].projects[0]), recordAppearance(project));
  assert.deepEqual(recordAppearance(nav.favorites[0]), recordAppearance(project));
  assert.deepEqual(workspaceHeading({ active: 'project:p', loadedView: 'project:p', selectedProject: project }, { records }).appearance, recordAppearance(project));
  assert.deepEqual(taskDestination({ project_id: 'p', area_id: 'a' }, records).appearance, recordAppearance(project));
  assert.deepEqual(taskDestination({ area_id: 'a' }, records).appearance, recordAppearance(area));
  assert.deepEqual(taskDestination({ project_id: 'missing' }, records), { kind: 'project', label: 'Project' });
  assert.deepEqual(taskDestination({}, records), { kind: 'inbox', label: 'Inbox' });
});

test('appearance is revision guarded, independent per record, resettable and idempotent', async () => {
  const f = fixture();
  try {
    const area = await f.create('Area', 'Area', { icon: 'book-open', color: 'blue' });
    const project = await f.create('Project', 'Project', { description: 'Preserve', icon: 'code', color: 'purple' }, { area_id: area.id });
    const task = await f.create('Task', 'Task', {}, { project_id: project.id });
    const args = { id: project.id, expected_revision: project.revision, mutation_key: f.mutation(), data: { color: 'green' } };
    const result = await f.call('update', args);
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.record.data, { ...project.data, color: 'green' });
    const replay = await f.call('update', args);
    assert.equal(replay.replayed, true);
    assert.deepEqual(replay.record, result.record);
    const changes = count(f, 'lifeos_changes');
    expectError(await f.call('update', { ...args, mutation_key: f.mutation() }), 'REVISION_CONFLICT');
    expectError(await f.call('update', { ...args, expected_revision: result.record.revision, mutation_key: f.mutation(), data: { color: '#ff00ff' } }), 'INVALID_ARGUMENT');
    assert.equal(count(f, 'lifeos_changes'), changes);
    const reset = await f.update(result.record, { data: { icon: null, color: null } });
    assert.equal(recordAppearance(reset), null);
    assert.equal(reset.data.description, 'Preserve');
    assert.equal(reset.area_id, area.id);
    assert.deepEqual((await f.call('get', { id: area.id })).record, area);
    assert.deepEqual((await f.call('get', { id: task.id })).record, task);
  } finally {
    f.sqlite.close();
  }
});
