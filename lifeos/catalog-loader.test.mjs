import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_KINDS, createCatalogLoader } from './ui/features/workspace-navigation/catalog-loader.mjs';

const result = (kind, id = kind) => ({ items: [{ id }], partial: kind === 'Project' });

test('navigation reuses a single pending and recently confirmed catalog; expiry fetches again', async () => {
  let time = 0;
  const calls = [];
  const snapshots = [];
  const loader = createCatalogLoader({
    read: async ({ kind }) => {
      calls.push(kind);
      return result(kind);
    },
    onSuccess: (value) => snapshots.push(value),
    onError: () => assert.fail('unexpected error'),
    now: () => time,
  });
  const first = loader.ensure();
  assert.equal(loader.ensure(), first);
  await first;
  time = 29_999;
  await loader.ensure();
  assert.deepEqual(calls, CATALOG_KINDS);
  assert.equal(snapshots[0].partial, true);
  time = 30_000;
  await loader.ensure();
  assert.equal(calls.length, 2 * CATALOG_KINDS.length);
  assert.equal(snapshots.length, 2);
});

test('explicit refresh supersedes a pending catalog and late responses cannot overwrite it', async () => {
  const requests = [];
  const snapshots = [];
  const loader = createCatalogLoader({
    read: ({ kind }) => new Promise((resolve) => requests.push({ kind, resolve })),
    onSuccess: (value) => snapshots.push(value),
    onError: () => assert.fail('unexpected error'),
  });
  const older = loader.ensure();
  await Promise.resolve();
  const newer = loader.refresh();
  await Promise.resolve();
  const count = CATALOG_KINDS.length;
  assert.equal(requests.length, count * 2);
  for (const { kind, resolve } of requests.slice(count)) resolve(result(kind, 'new'));
  await newer;
  for (const { kind, resolve } of requests.slice(0, count)) resolve(result(kind, 'old'));
  await older;
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].records.Area[0].id, 'new');
});

test('failure leaves catalog retryable; invalidation prevents a late commit', async () => {
  let fail = true;
  let errors = 0;
  let successes = 0;
  const loader = createCatalogLoader({
    read: async ({ kind }) => {
      if (fail) throw Error('offline');
      return result(kind);
    },
    onSuccess: () => successes++,
    onError: () => errors++,
  });
  await loader.ensure();
  assert.equal(errors, 1);
  fail = false;
  await loader.ensure();
  assert.equal(successes, 1);
  const pending = loader.refresh();
  loader.invalidate();
  await pending;
  assert.equal(successes, 1);
  await loader.ensure();
  assert.equal(successes, 2);
});

test('cold partial failure exposes healthy navigation and retries missing sources', async () => {
  let fail = true;
  const snapshots = [];
  const loader = createCatalogLoader({
    read: async ({ kind }) => {
      if (fail && kind === 'Project') throw Error('offline');
      return result(kind);
    },
    onSuccess: (value) => snapshots.push(value),
    onError: () => assert.fail('healthy sources must remain available'),
  });
  await loader.ensure();
  assert.deepEqual(snapshots[0].failed, ['Project']);
  assert.deepEqual(snapshots[0].records.Area, [{id:'Area'}]);
  assert.deepEqual(snapshots[0].records.Project, []);
  fail = false;
  await loader.ensure();
  assert.deepEqual(snapshots[1].failed, []);
  assert.deepEqual(snapshots[1].records.Project, [{id:'Project'}]);
});

test('partial refresh retains only failed source snapshot and updates healthy sources', async () => {
  let fail = false;
  const snapshots = [];
  const loader = createCatalogLoader({
    read: async ({kind}) => {
      if (fail && kind === 'Project') throw Error('offline');
      return result(kind, fail ? 'new' : 'old');
    },
    onSuccess: (value) => snapshots.push(value),
    onError: () => assert.fail('unexpected total failure'),
  });
  await loader.refresh();
  fail = true;
  await loader.refresh();
  assert.deepEqual(snapshots[1].failed, ['Project']);
  assert.deepEqual(snapshots[1].records.Project, [{id:'old'}]);
  assert.deepEqual(snapshots[1].records.Area, [{id:'new'}]);
  assert.equal(snapshots[1].partial, true);
});


test('a newly created nested project reconciles a fresh catalog without waiting for TTL', async () => {
  const root = { id: 'root', revision: 1, project_id: null };
  const child = { id: 'child', revision: 1, project_id: 'root' };
  const grandchild = { id: 'grandchild', revision: 1, project_id: 'child' };
  let projects = [];
  const calls = [];
  const snapshots = [];
  const loader = createCatalogLoader({
    now: () => 100,
    read: async ({ kind }) => {
      calls.push(kind);
      return { items: kind === 'Project' ? [...projects] : [], partial: false };
    },
    onSuccess: (snapshot) => snapshots.push(snapshot),
    onError: () => assert.fail('unexpected error'),
  });
  await loader.ensure();
  projects = [root, child, grandchild];
  // Hash navigation reuses a fresh snapshot, but the selected project is
  // independently confirmed by the route GET.
  await loader.ensure();
  assert.equal(calls.length, CATALOG_KINDS.length);
  await loader.ensureProject(grandchild);
  assert.deepEqual(snapshots.at(-1).records.Project, projects);
  assert.equal(calls.length, 2 * CATALOG_KINDS.length);
  await loader.ensureProject(child);
  await loader.ensureProject(grandchild);
  assert.equal(calls.length, 2 * CATALOG_KINDS.length);

  const moved = { ...child, revision: 2, project_id: null };
  projects = [root, moved, grandchild];
  await loader.ensureProject(moved);
  assert.deepEqual(snapshots.at(-1).records.Project, projects);
  assert.equal(calls.length, 3 * CATALOG_KINDS.length);
});

test('project reconciliation shares pending reads and ignores late catalog generations', async () => {
  const project = { id: 'child', revision: 1, project_id: 'root' };
  const root = { id: 'root', revision: 1, project_id: null };
  const requests = [];
  const snapshots = [];
  const loader = createCatalogLoader({
    now: () => 100,
    read: ({ kind }) => new Promise((resolve) => requests.push({ kind, resolve })),
    onSuccess: (snapshot) => snapshots.push(snapshot),
    onError: () => assert.fail('unexpected error'),
  });
  const first = loader.ensure();
  const confirm = loader.ensureProject(project);
  await Promise.resolve();
  const count = CATALOG_KINDS.length;
  assert.equal(requests.length, count);
  for (const { kind, resolve } of requests) {
    resolve({ items: kind === 'Project' ? [root, project] : [], partial: false });
  }
  await Promise.all([first, confirm]);
  assert.equal(requests.length, count);
  assert.equal(snapshots.length, 1);

  const old = loader.refresh();
  await Promise.resolve();
  const latest = loader.refresh();
  await Promise.resolve();
  const moved = { ...project, revision: 2, project_id: null };
  const check = loader.ensureProject(moved);
  for (const { kind, resolve } of requests.slice(count * 2)) {
    resolve({ items: kind === 'Project' ? [root, moved] : [], partial: false });
  }
  await Promise.all([latest, check]);
  for (const { kind, resolve } of requests.slice(count, count * 2)) {
    resolve({ items: kind === 'Project' ? [root, project] : [], partial: false });
  }
  await old;
  assert.equal(snapshots.length, 2);
  assert.deepEqual(snapshots.at(-1).records.Project, [root, moved]);
  assert.equal(requests.length, count * 3);
});

test('a missing ancestor triggers one bounded reconciliation even in a partial catalog', async () => {
  const project = { id: 'child', revision: 1, project_id: 'missing' };
  let calls = 0;
  const loader = createCatalogLoader({
    now: () => 100,
    read: async ({ kind }) => {
      calls++;
      return { items: kind === 'Project' ? [project] : [], partial: kind === 'Project' };
    },
    onSuccess: () => {},
    onError: () => assert.fail('unexpected error'),
  });
  await loader.ensure();
  await loader.ensureProject(project);
  assert.equal(calls, 2 * CATALOG_KINDS.length);
});

test('unmount invalidation prevents a waiting project reconciliation from starting a new read', async () => {
  const requests = [];
  let successes = 0;
  const loader = createCatalogLoader({
    read: ({ kind }) => new Promise((resolve) => requests.push({ kind, resolve })),
    onSuccess: () => successes++,
    onError: () => assert.fail('unexpected error'),
  });
  const first = loader.ensure();
  const check = loader.ensureProject({ id: 'new', revision: 1, project_id: 'root' });
  await Promise.resolve();
  loader.invalidate();
  for (const { resolve } of requests) resolve({ items: [], partial: false });
  await Promise.all([first, check]);
  assert.equal(requests.length, CATALOG_KINDS.length);
  assert.equal(successes, 0);
});
