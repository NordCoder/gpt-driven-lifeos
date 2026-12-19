import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  categoryKinds,
  commandResults,
  createCommandList,
  loadCommandIndex,
  loadRecentRecords,
  mergeSearchSources,
  recentSearchResults,
  rememberSearchResult,
} from './ui/features/workspace-search/command-model.mjs';
import { searchRecords } from './ui/features/workspace-search/search-model.mjs';

test('command results use immediate navigation and replace stale catalog kinds with loaded search data', () => {
  const catalog = { Project: [{ id: 'p', kind: 'Project', title: 'Old project', data: {} }] };
  assert.equal(commandResults('quick capture').length, 0);
  assert.ok(commandResults('new task').some((entry) => entry.kind === 'Task'));
  assert.ok(commandResults('calendar').some((entry) => entry.route === 'calendar'));
  assert.ok(commandResults('old project', catalog).some((entry) => entry.record?.id === 'p'));
  assert.equal(commandResults('old project', catalog, { records: { Project: [] } }).length, 0);
});

test('palette scopes reads and shares in-flight pages within a single search', async () => {
  const calls = [];
  let open = true;
  const list = createCommandList(
    () => open,
    async (op, { kind, cursor }) => {
      assert.equal(op, 'list');
      calls.push([kind, cursor]);
      if (kind === 'Project' && calls.filter(([k]) => k === kind).length === 1) throw Error();
      if (kind === 'Event') open = false;
      return {
        items: [],
        next_cursor: kind === 'Event' || (kind === 'Task' && !cursor) ? 'second' : null,
      };
    },
  );
  const load = (category) => loadCommandIndex(list, () => open, categoryKinds(category));
  await Promise.all([load('tasks'), load('tasks')]);
  assert.deepEqual(calls, [
    ['Task', null],
    ['Task', 'second'],
  ]);
  assert.deepEqual((await load('projects')).failed, ['Project']);
  assert.deepEqual((await load('projects')).failed, []);
  assert.deepEqual(calls.slice(2), [
    ['Project', null],
    ['Area', null],
    ['Project', null],
  ]);
  await load('tasks');
  assert.equal(calls.length, 5);
  await assert.rejects(list({ kind: 'Event' }));
  assert.deepEqual(calls.slice(5), [['Event', null]]);
  assert.deepEqual(
    ['tasks', 'projects', 'other'].flatMap(categoryKinds).sort(),
    [...categoryKinds('all')].sort(),
  );
});

test('one failed search source does not discard other results', async () => {
  const result = await loadCommandIndex(async ({ kind }) => {
    if (kind === 'Event') throw Error('offline');
    return { items: [], partial: kind === 'Task' };
  });
  assert.deepEqual(result.failed, ['Event']);
  assert.deepEqual(result.partial, ['Task']);
  assert.deepEqual(result.records.Project, []);
});

test('search ranks exact titles, prefixes, title tokens, descriptions and metadata', () => {
  const task = (id, title, data = {}) => ({ id, kind: 'Task', title, data });
  const rows = [
    task('metadata', 'A task', { labels: 'interface design' }),
    task('body', 'B task', { description: 'interface design' }),
    task('tokens', 'Work on design and interface'),
    task('prefix', 'Interface design review'),
    task('exact', 'Interface design'),
    { ...task('archived', 'Interface design'), archived_at: '2026-01-01' },
  ];
  assert.deepEqual(
    searchRecords({ Task: rows }, 'INTERFACE   DESIGN').map((row) => row.id),
    ['exact', 'prefix', 'tokens', 'body', 'metadata'],
  );
});

test('categories filter before truncation and task context comes from confirmed records', () => {
  const project = { id: 'p', kind: 'Project', title: 'Interface project', data: {} };
  const task = { id: 't', kind: 'Task', title: 'Interface task', project_id: 'p', data: {} };
  const records = { Project: [project] };
  const result = commandResults('interface', records, null, {
    loaded: { Task: [task] },
    category: 'tasks',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].detail, 'Task · Interface project');
  assert.equal(
    commandResults('interface', records, null, { category: 'projects' })[0].record.id,
    'p',
  );
  assert.equal(commandResults('interface', records, null, { category: 'other' }).length, 0);
});

test('recents store identifiers and resolve current titles, excluding archived records', () => {
  const old = { id: 'a', kind: 'Project', title: 'Old name', data: {} };
  const current = { ...old, title: 'New name' };
  const entry = commandResults('old name', { Project: [old] })[0];
  const recent = rememberSearchResult([], entry);
  assert.deepEqual(recent, [{ id: 'a', kind: 'Project' }]);
  assert.deepEqual(rememberSearchResult(recent, entry), recent);
  assert.equal(recentSearchResults(recent, { Project: [current] })[0].title, 'New name');
  assert.deepEqual(
    recentSearchResults(recent, { Project: [{ ...current, archived_at: 'now' }] }),
    [],
  );
  assert.deepEqual(recentSearchResults(recent, {}), []);
});

test('recents request only known identifiers and never download Markdown or reopen locked notes', async () => {
  const recent = Array.from({ length: 10 }, (_, n) => ({
    id: String(n),
    kind: n % 2 ? 'Task' : 'JournalEntry',
  })).reduce((ids, record) => rememberSearchResult(ids, { record }), []);
  assert.equal(recent.length, 8);
  const calls = [];
  const { records, failed } = await loadRecentRecords(recent, async (op, { id }) => {
    calls.push([op, id]);
    if (id === '8') throw Object.assign(Error(), { code: 'NOT_FOUND' });
    const row = { ...recent.find((item) => item.id === id), title: id, archived_at: id === '5' };
    return op === 'note_stat' ? row : { record: row };
  });
  assert.equal(failed, false);
  assert.deepEqual(
    calls,
    recent.map(({ id, kind }) => [kind === 'Task' ? 'get' : 'note_stat', id]),
  );
  assert.deepEqual(
    recentSearchResults(recent, records).map((entry) => entry.title),
    ['9', '7', '6', '4', '3', '2'],
  );
  assert.equal(
    (
      await loadRecentRecords(recent, async () => {
        throw Error();
      })
    ).failed,
    true,
  );
  for (const code of ['AUTH_REQUIRED', 'ACCESS_DENIED']) {
    await assert.rejects(
      loadRecentRecords(recent, async () => {
        throw Object.assign(Error(), { code });
      }),
      { code },
    );
  }
});

test('partial index retains immediate records outside its cap without duplicates', () => {
  const old = { id: 'a', kind: 'Task', title: 'Old', data: {} };
  const fresh = { ...old, title: 'Fresh' };
  const other = { ...old, id: 'b' };
  const merged = mergeSearchSources(
    {},
    { Task: [old, other] },
    {
      records: { Task: [fresh] },
      partial: ['Task'],
    },
  );
  assert.deepEqual(merged.Task, [fresh, other]);
});

test('active Markdown search results and recents navigate to stable documents', () => {
  const id = 'los_' + 'a'.repeat(32);
  const note = {
    id,
    kind: 'JournalEntry',
    title: 'Private diary',
    data: { body: 'Unique source' },
  };
  const entry = commandResults('unique source', { JournalEntry: [note] })[0];
  assert.equal(entry.route, 'note:' + id);
  assert.equal(entry.record, note);
  const recent = rememberSearchResult([], entry);
  const renamed = { ...note, title: 'Renamed diary' };
  const restored = recentSearchResults(recent, { JournalEntry: [renamed] })[0];
  assert.equal(restored.route, entry.route);
  assert.equal(restored.title, renamed.title);
  assert.deepEqual(
    commandResults('private diary', { JournalEntry: [{ ...note, archived_at: 'now' }] }),
    [],
  );
  assert.deepEqual(
    recentSearchResults(recent, { JournalEntry: [{ ...note, archived_at: 'now' }] }),
    [],
  );
});

test('closing search leaves queued sources untouched', async () => {
  let active = true;
  const reads = [];
  await loadCommandIndex(
    async ({ kind }) => {
      reads.push(kind);
      await Promise.resolve();
      active = false;
      return { items: [] };
    },
    () => active,
  );
  assert.ok(reads.length > 0 && reads.length <= 6);
  assert.equal(new Set(reads).size, reads.length);
});

test('workspace search retains available results and marks missing sources, but rejects access errors', async () => {
  const { queryView } = await import('./ui/app/model/view-queries.mjs');
  const list = async ({ kind }) => {
    if (kind === 'Project') throw new Error('offline');
    return { items: [{ id: kind }], partial: kind === 'Area' };
  };
  const { records, partial } = await queryView('search', { list });
  assert.deepEqual(records.Task, [{ id: 'Task' }]);
  assert.equal(partial.Task, false);
  assert.equal(partial.Project, true);
  assert.equal(partial.Area, true);
  for (const code of ['AUTH_REQUIRED', 'ACCESS_DENIED', 'NETWORK_UNKNOWN']) {
    await assert.rejects(
      queryView('search', {
        list: async () => {
          throw Object.assign(new Error(), { code });
        },
      }),
      { code: code === 'NETWORK_UNKNOWN' ? 'SEARCH_UNAVAILABLE' : code },
    );
  }
});
