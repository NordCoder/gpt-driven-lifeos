import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError } from './test-fixture.mjs';
import { executeLifeOS } from './service.mjs';
import { readAll } from './ui/shared/api/pagination.mjs';

const context = (record) => ({ kind: 'Task', task_context_id: record.id });
const childOf = (f, parent, title) => f.create('Task', title, { parent_id: parent.id });
const ids = (rows) => rows.map((row) => row.id).sort();

test('the task inspector reads only the task, active parent and direct children by ID', async () => {
  const f = fixture();
  const top = await f.create('Task', 'Top');
  const parent = await childOf(f, top, 'Parent');
  const target = await childOf(f, parent, 'Duplicate');
  await childOf(f, parent, 'Duplicate');
  const child = await childOf(f, target, 'Duplicate');
  await childOf(f, child, 'Grandchild');
  const archived = await childOf(f, target, 'Archived');
  await f.call('archive', { id: archived.id, expected_revision: 1, mutation_key: f.mutation() });
  const result = await f.call('list', { ...context(target), full: true });
  assert.equal(result.status, 'ok');
  assert.deepEqual(
    result.items,
    [parent, target, child].sort((a, b) => a.id.localeCompare(b.id)),
  );
  assert.equal(result.next_cursor, null);
});

test('the web context follows every cursor while excluding unrelated tasks', async () => {
  const f = fixture();
  const task = await f.create('Task', 'Root');
  const expected = [task];
  for (let i = 0; i < 53; i++) expected.push(await childOf(f, task, 'Child ' + i));
  await f.create('Task', 'Other');
  let pages = 0;
  const result = await readAll(context(task), {
    list: async (args) => {
      pages++;
      assert.equal(args.task_context_id, task.id);
      const response = await f.call('list', args);
      assert.equal(response.status, 'ok');
      return response;
    },
  });
  assert.ok(pages > 1);
  assert.deepEqual(ids(result.items), ids(expected));
  assert.equal(result.partial, false);
});

test('a missing, wrong-kind or archived anchor does not expose a related row', async () => {
  const f = fixture();
  const task = await f.create('Task', 'Root');
  const archived = await childOf(f, task, 'Child');
  const project = await f.create('Project', 'Project');
  const receipt = await f.call('archive', {
    id: archived.id,
    expected_revision: 1,
    mutation_key: f.mutation(),
  });
  assert.equal(receipt.status, 'ok');
  for (const anchor of [archived, project, { id: 'los_' + '0'.repeat(32) }]) {
    const result = await f.call('list', { ...context(anchor), full: true });
    assert.deepEqual(result.items, []);
    assert.equal(result.next_cursor, null);
  }
});

test('task context is a web-only full Task read with no unrelated scopes', async () => {
  const f = fixture();
  const task = await f.create('Task', 'Root');
  const args = { ...context(task), full: true };
  for (const override of [
    { kind: 'JournalEntry' },
    { full: false },
    { task_context_id: 'bad' },
    { include_archived: true },
    { query: 'root' },
    { project_id: task.id },
  ]) {
    expectError(await f.call('list', { ...args, ...override }), 'INVALID_ARGUMENT');
  }
  expectError(
    await executeLifeOS({
      request: f.req('list'),
      env: f.env,
      channel: 'mcp',
      operation: 'list',
      loadArgs: () => args,
    }),
    'INVALID_ARGUMENT',
  );
  expectError(
    await f.call('list', args, { headers: { 'oai-authenticated-user-id': 'another' } }),
    'AUTH_REQUIRED',
  );
});

test('exact task scopes distinguish absent links from unrestricted list filters', async () => {
  const f = fixture();
  const project = await f.create('Project', 'Reading');
  const area = await f.create('Area', 'Study');
  const table = await f.create(
    'Collection',
    'Courses',
    { fields: [{ key: 'name', type: 'text', label: 'Name' }] },
    { area_id: area.id },
  );
  const subject = await f.create(
    'CollectionRecord',
    'English',
    { name: 'English' },
    { collection_id: table.id },
  );
  const project_id = project.id;
  const area_id = area.id;
  const subject_id = subject.id;
  const inbox = await f.create('Task', 'Inbox');
  const scoped = await f.create('Task', 'Project', {}, { project_id });
  const linked = await f.create('Task', 'Project + Area', {}, { project_id, area_id });
  const course = await f.create('Task', 'With subject', { subject_id }, { project_id, area_id });
  const base = { kind: 'Task', full: true };
  for (const [filters, expected] of [
    [{}, inbox],
    [{ project_id }, scoped],
    [{ project_id, area_id }, linked],
    [{ project_id, area_id, subject_id }, course],
  ]) {
    const result = await f.call('list', { ...base, ...filters, exact_task_scope: true });
    assert.deepEqual(result.items, [expected]);
  }
  const broad = await f.call('list', { ...base, project_id });
  assert.deepEqual(ids(broad.items), ids([scoped, linked, course]));
});

test('exact task scopes do not change MCP or allow ambiguous web modes', async () => {
  const f = fixture();
  const args = { kind: 'Task', full: true, exact_task_scope: true };
  for (const override of [
    { kind: 'Area' },
    { full: false },
    { exact_task_scope: 'yes' },
    { task_context_id: 'los_' + '0'.repeat(32) },
  ]) {
    expectError(await f.call('list', { ...args, ...override }), 'INVALID_ARGUMENT');
  }
  expectError(
    await executeLifeOS({
      request: f.req('list'),
      env: f.env,
      channel: 'mcp',
      operation: 'list',
      loadArgs: () => args,
    }),
    'INVALID_ARGUMENT',
  );
});
