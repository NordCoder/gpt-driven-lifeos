import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspacePrefetch } from './ui/app/model/workspace-prefetch.mjs';

const result = (kind, id = kind, revision = 1, partial = false) => ({
  items: [{ kind, id, revision, data: {} }],
  partial,
});

test('one shared task read seeds Inbox and Today before events arrive', async () => {
  const requests = [];
  const loader = createWorkspacePrefetch({
    now: () => 10,
    list: ({ kind }) => new Promise((resolve) => requests.push({ kind, resolve })),
  });
  const warming = loader.warm();
  const joined = loader.read({ kind: 'Task' });
  await Promise.resolve();
  assert.equal(requests.length, 4);
  requests.find(({ kind }) => kind === 'Task').resolve(result('Task'));
  await joined;
  assert.deepEqual(loader.snapshot('inbox').pendingKinds, []);
  assert.deepEqual(loader.snapshot('today').pendingKinds, ['Event']);
  assert.deepEqual(loader.snapshot('today').records, { Task: result('Task').items });
  for (const { kind, resolve } of requests.filter(({ kind }) => kind !== 'Task'))
    resolve(result(kind, kind, 1, kind === 'Area'));
  await warming;
  assert.deepEqual(loader.snapshot('today').pendingKinds, []);
  assert.equal(loader.snapshot('areas').partial.Area, true);
  assert.deepEqual(loader.snapshot('areas').areas, result('Area').items);
  assert.equal(loader.snapshot('project:some-id'), null);
  await loader.warm();
  assert.equal(requests.length, 4);
});

test('catalog reads seed indexes, but scoped lists never seed a global view', async () => {
  const calls = [];
  const loader = createWorkspacePrefetch({
    list: async (source) => {
      calls.push(source);
      return result(source.kind);
    },
  });
  await loader.read({ kind: 'Task', project_id: 'p' });
  assert.equal(loader.snapshot('inbox'), null);
  await loader.readCatalog({ kind: 'Area' });
  await loader.readCatalog({ kind: 'Project' });
  await loader.read({ kind: 'Task' });
  await loader.warm();
  assert.deepEqual(calls, [
    { kind: 'Task', project_id: 'p' },
    { kind: 'Area' },
    { kind: 'Project' },
    { kind: 'Task' },
    { kind: 'Event' },
  ]);
});

test('receipts survive late reads, including archived rows; unknown mutations invalidate', async () => {
  const requests = [];
  const loader = createWorkspacePrefetch({
    list: ({ kind }) => new Promise((resolve) => requests.push({ kind, resolve })),
  });
  const first = loader.read({ kind: 'Task' });
  await Promise.resolve();
  requests[0].resolve(result('Task', 't', 1));
  await first;
  const late = loader.read({ kind: 'Task' });
  await Promise.resolve();
  loader.invalidate([{ kind: 'Task', id: 't', revision: 2, data: { status: 'done' } }]);
  requests[1].resolve(result('Task', 't', 1));
  await late;
  assert.equal(loader.snapshot('inbox').records.Task[0].revision, 2);
  loader.invalidate([{ kind: 'Task', id: 't', revision: 3, archived_at: 'date' }]);
  assert.deepEqual(loader.snapshot('inbox').records.Task, []);
  assert.equal(loader.snapshot('areas'), null);
  loader.invalidate();
  assert.equal(loader.snapshot('inbox'), null);
});

test('failed warm sources remain missing and retryable; latest catalog generation wins', async () => {
  let fail = true;
  const loader = createWorkspacePrefetch({
    list: async ({ kind }) => {
      if (fail && kind === 'Event') throw Error('offline');
      return result(kind);
    },
  });
  await loader.warm();
  assert.deepEqual(loader.snapshot('today').pendingKinds, ['Event']);
  fail = false;
  await loader.warm();
  assert.deepEqual(loader.snapshot('today').pendingKinds, []);
  const requests = [];
  const catalog = createWorkspacePrefetch({
    list: () => new Promise((resolve) => requests.push(resolve)),
  });
  const old = catalog.readCatalog({ kind: 'Project' });
  const latest = catalog.readCatalog({ kind: 'Project' });
  await Promise.resolve();
  requests[1](result('Project', 'new'));
  await latest;
  requests[0](result('Project', 'old'));
  await old;
  assert.equal(catalog.snapshot('projects').records.Project[0].id, 'new');
});
