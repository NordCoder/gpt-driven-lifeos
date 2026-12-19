import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queryView } from './ui/app/model/view-queries.mjs';
import { mergeConfirmedRecords } from './ui/app/model/record-cache.mjs';

const result = (items, partial = false) => ({ items, partial });
const task = (id, fields = {}) => ({ id, kind: 'Task', revision: 1, data: {}, ...fields });

test('calendar loads tasks and events with independent partial flags', async () => {
  const calls = [];
  const snapshot = await queryView('calendar', {
    list: async (args) => {
      calls.push(args);
      return result([{ id: args.kind }], args.kind === 'Event');
    },
  });
  assert.deepEqual(calls, [{ kind: 'Task' }, { kind: 'Event' }]);
  assert.deepEqual(snapshot.records, { Task: [{ id: 'Task' }], Event: [{ id: 'Event' }] });
  assert.deepEqual(snapshot.partial, { Task: false, Event: true });
});

test('study queries only request expanded subjects belonging to the current collection', async () => {
  const calls = [];
  const snapshot = await queryView('area:study', {
    request: async (operation, args) => {
      assert.equal(operation, 'get');
      assert.equal(args.id, 'study');
      return { record: { id: 'study', kind: 'Area', title: 'Renamed area' } };
    },
    expandedSubjects: () => new Set(['subject-a', 'unrelated']),
    list: async (args) => {
      calls.push(args);
      if (args.kind === 'Collection') return result([{ id: 'subjects', title: 'Предметы', area_id: 'study' }]);
      if (args.kind === 'Task' && args.area_id) return result([]);
      if (args.kind === 'CollectionRecord') return result([{ id: 'subject-a' }, { id: 'subject-b' }]);
      return result([{ id: args.kind, data: { subject_id: args.subject_id } }], args.kind === 'Task');
    },
  });
  assert.deepEqual(calls, [
    { kind: 'Collection', area_id: 'study' },
    { kind: 'Task', area_id: 'study' },
    { kind: 'CollectionRecord', collection_id: 'subjects' },
    { kind: 'Task', subject_id: 'subject-a' },
    { kind: 'JournalEntry', subject_id: 'subject-a' },
  ]);
  assert.equal(snapshot.records.CollectionRecord.length, 2);
  assert.equal(snapshot.partial.Task, true);
  assert.equal(snapshot.partial.JournalEntry, false);
});

test('ambiguous study collections report a local warning instead of choosing one or hiding tasks', async () => {
  const snapshot = await queryView('area:study', {
    request: async () => ({ record: { id: 'study', kind: 'Area', title: 'Учёба' } }),
    list: async ({kind}) => result(kind === 'Collection'
      ? [{ id: 'a', title: 'Предметы', area_id: 'study' }, { id: 'b', title: 'Предметы', area_id: 'study' }]
      : [task('keep', {area_id:'study'})]),
  });
  assert.equal(snapshot.areaIssue, 'AMBIGUOUS_SUBJECT_COLLECTION');
  assert.equal(snapshot.collection, null);
  assert.equal(snapshot.records.Task[0].id, 'keep');
});

test('confirmed records cannot overwrite newer revisions or insert unrelated rows', () => {
  const current = { Task: [
    task('old', { revision: 5, project_id: 'p' }),
    task('archive', { project_id: 'p' }),
  ] };
  const next = mergeConfirmedRecords(current, [
    task('old', { revision: 4, title: 'stale receipt' }),
    task('archive', { revision: 2, archived_at: '2026-12-07T10:00:00Z' }),
    task('other', { project_id: 'q' }),
    task('new', { project_id: 'p' }),
  ], 'project:p');
  assert.deepEqual(next.Task.map((row) => row.id), ['new', 'old']);
  assert.equal(next.Task[1].revision, 5);
  assert.equal(current.Task.length, 2);
});

test('collection receipts cannot insert rows from another collection', () => {
  const next = mergeConfirmedRecords({ CollectionRecord: [] }, [
    { id: 'other', kind: 'CollectionRecord', collection_id: 'q' },
    { id: 'own', kind: 'CollectionRecord', collection_id: 'p' },
  ], 'collection:p');
  assert.deepEqual(next.CollectionRecord.map((row) => row.id), ['own']);
});


test('Today fetches task, event and habit records with independent coverage', async () => {
  const calls = [];
  const snapshot = await queryView('today', {
    list: async (args) => {
      calls.push(args);
      return result([], args.kind === 'Event');
    },
  });
  assert.deepEqual(calls, [{kind:'Task'}, {kind:'Event'}, {kind:'Routine'}]);
  assert.deepEqual(snapshot.partial, {Task:false, Event:true, Routine:false});
});


test('moving a confirmed task out of its project removes it immediately without waiting for refresh', () => {
  const current = { Task: [task('move', { project_id: 'p' }), task('stay', { project_id: 'p' })] };
  const moved = task('move', { project_id: 'q', revision: 2 });
  assert.deepEqual(mergeConfirmedRecords(current, [moved], 'project:p').Task.map(row => row.id), ['stay']);
  assert.deepEqual(mergeConfirmedRecords({Task:[]}, [moved], 'project:q').Task, [moved]);
});

test('custom Overview reuses its initial task list, including partial coverage', async () => {
  const calls = [];
  const page = {
    id: 'page', kind: 'WorkspacePage',
    data: {
      show_on_home: true,
      layout: [
        { key: 'all', type: 'list', title: 'Tasks', source: { kind: 'Task' } },
        { key: 'count', type: 'cards', title: 'Count', source: { kind: 'Task' } },
      ],
    },
  };
  const list = async (args) => {
    calls.push(args);
    return args.kind === 'WorkspacePage' ? result([page]) : result([task('t')], true);
  };
  const first = await queryView('home', { list });
  assert.equal(first.dashboard.blocks.length, 2);
  assert.equal(first.dashboard.blocks[0].result.partial, true);
  assert.equal(first.dashboard.blocks[1].result.items[0].id, 't');
  assert.equal(calls.filter((args) => args.kind === 'Task').length, 1);
  await queryView('home', { list });
  assert.equal(calls.filter((args) => args.kind === 'Task').length, 2);
});

test('detail routes reject missing, wrong-kind, wrong-id and archived records', async () => {
  for (const [route, kind, code] of [
    ['area', 'Area', 'AREA_UNAVAILABLE'],
    ['goal', 'Goal', 'GOAL_UNAVAILABLE'],
    ['project', 'Project', 'PROJECT_UNAVAILABLE'],
    ['collection', 'Collection', 'COLLECTION_UNAVAILABLE'],
    ['subject', 'CollectionRecord', 'SUBJECT_UNAVAILABLE'],
    ['page', 'WorkspacePage', 'PAGE_UNAVAILABLE'],
  ]) {
    for (const record of [
      null,
      { id: 'target', kind: 'Task' },
      { id: 'other', kind },
      { id: 'target', kind, archived_at: 'date' },
    ]) {
      await assert.rejects(queryView(route + ':target', {
        request: async () => ({ record }),
        list: async () => result([]),
      }), { code });
    }
  }
});

test('subject direct route rejects archived or incompatible parent collection', async () => {
  const subject = { id: 'target', kind: 'CollectionRecord', collection_id: 'parent' };
  for (const parent of [
    { id: 'parent', kind: 'Collection', archived_at: 'date' },
    { id: 'parent', kind: 'Task' },
  ]) {
    await assert.rejects(queryView('subject:target', {
      request: async (_, {id}) => ({ record: id === 'target' ? subject : parent }),
      list: async () => result([]),
    }), { code: 'SUBJECT_UNAVAILABLE' });
  }
});

test('Browse consumes the shared navigation catalog without issuing view-specific reads', async () => {
  const snapshot = await queryView('browse', {
    request: async () => assert.fail('Browse must not request separate records'),
    list: async () => assert.fail('Browse must not reload the catalog or tasks'),
  });
  assert.deepEqual(snapshot, { records: {}, partial: {} });
});

test('project and area publish validated titles before the scoped lists settle', async () => {
  for (const kind of ['Area', 'Project']) {
    const record = { id: 'early', kind, title: 'First', data: { area_view: 'tasks' } };
    const names = [];
    let release, reads = 0;
    const pending = new Promise((resolve) => { release = resolve; });
    const load = queryView(kind.toLowerCase() + ':early', {
      request: async () => { reads++; return { record }; },
      onHeading: (item) => names.push(item),
      list: () => pending,
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(names, [record]);
    release(result([]));
    await load;
    assert.equal(reads, 1);
  }
});
