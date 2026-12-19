import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDomBundle } from './test-ui-bundle.mjs';
import { createRequestWindow } from './test-request-window.mjs';

const bundle = buildDomBundle({
  stdin: {
    contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {useTaskMutations} from './lifeos/ui/features/task-mutations/useTaskMutations.mjs';
      window.IS_REACT_ACT_ENVIRONMENT = true;
      window.act = React.act;
      function Harness() {
        window.tasks = useTaskMutations({
          taskRecords: window.records,
          applyRecords: window.apply,
          onNotice: () => {},
          refresh: () => {},
        });
        return null;
      }
      const root = createRoot(document.getElementById('root'));
      window.unmount = () => React.act(() => root.unmount());
      window.redraw = () => React.act(() => root.render(<React.StrictMode><Harness /></React.StrictMode>));
      window.redraw();`,
    resolveDir: process.cwd(),
    loader: 'jsx',
  },
});

function setup(t, records) {
  const { win, requests } = createRequestWindow(t);
  const receipts = [];
  win.matchMedia = (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' });
  win.records = records;
  win.apply = (rows) => receipts.push([...rows].map((row) => row.id));
  win.eval(bundle);

  const respond = (index, payload) => win.act(async () => requests[index].finish(payload));
  function checkLocks(pending, saving) {
    assert.deepEqual(new Set(win.tasks.pendingTasks), new Set(pending));
    assert.deepEqual(new Set(win.tasks.activeTaskWrites), new Set(saving));
    const { pendingTasks, activeTaskWrites, completionPhases } = win.tasks;
    win.redraw();
    assert.equal(win.tasks.pendingTasks, pendingTasks);
    assert.equal(win.tasks.activeTaskWrites, activeTaskWrites);
    assert.equal(win.tasks.completionPhases, completionPhases);
  }
  return { win, requests, receipts, respond, checkLocks };
}

const task = (id, parent_id, status = 'todo') => ({
  id,
  kind: 'Task',
  title: id,
  revision: 1,
  data: { parent_id, status },
});
const root = task('root');
const child = task('child', 'root');
const done = task('done', 'root', 'done');
const independent = task('independent');

test('an expired action cannot dismiss a more recent Undo', async (t) => {
  const { win, respond } = setup(t, [root, independent]);
  async function complete(record, index) {
    win.act(() => win.tasks.complete(record));
    await respond(index, {
      status: 'ok',
      records: [{ ...record, revision: 2, data: { status: 'done' } }],
    });
    assert.equal(win.tasks.undo.args.id, record.id);
    return win.tasks.undo;
  }
  const first = await complete(root, 0);
  const latest = await complete(independent, 1);
  win.act(() => win.tasks.expireUndo(first));
  assert.equal(win.tasks.undo, latest);
  win.act(() => win.tasks.expireUndo(latest));
  assert.equal(win.tasks.undo, null);
});

test('concurrent completion, lost receipt and undo lock only the affected tasks', async (t) => {
  const { win, requests, receipts, respond, checkLocks } = setup(t, [
    root,
    child,
    done,
    independent,
  ]);
  win.act(() => {
    win.tasks.complete(root);
    win.tasks.complete(child);
    assert.equal(win.tasks.archiveTask(child), false);
    assert.equal(win.tasks.archiveTask(independent), true);
  });
  assert.deepEqual(
    requests.map(({ op }) => op),
    ['complete_tree', 'archive'],
  );
  const all = ['root', 'child', 'independent'];
  checkLocks(all, all);
  assert.equal(win.tasks.completionPhases.get('child'), 'leaving');
  assert.equal(win.tasks.completionPhases.get('independent'), 'archiving');

  await respond(0, {});
  checkLocks(all, ['independent']);
  assert.equal(win.tasks.completionPhases.has('child'), false);
  assert.equal(win.tasks.completionPhases.get('independent'), 'archiving');
  win.act(() => {
    win.tasks.complete(child);
    win.tasks.reorderTasks([{ record: child, data: { position: 100 } }]);
    void win.tasks.moveTaskDate(child, '2027-01-03');
  });
  assert.equal(requests.length, 2);
  await respond(1, { status: 'error', error: { code: 'REVISION_CONFLICT' } });
  checkLocks(['root', 'child'], []);
  const retry = win.tasks.retries.get('root').run;
  win.act(() => {
    retry();
    retry();
  });
  assert.equal(requests.length, 3);
  assert.equal(requests[2].body, requests[0].body);
  const records = [root, child].map((row) => ({
    ...row,
    revision: 2,
    data: { ...row.data, status: 'done' },
  }));
  await respond(2, { status: 'ok', records });
  checkLocks([], []);
  assert.deepEqual(receipts, [['root', 'child']]);
  win.act(() => {
    void retry();
  });
  assert.equal(requests.length, 3);
  assert.equal(win.tasks.undo.phase, 'available');
  const previous = win.tasks.undo;
  assert.equal(win.tasks.retries.size, 0);

  win.act(() => {
    void win.tasks.undoCompletion();
  });
  checkLocks(['root', 'child'], ['root', 'child']);
  assert.equal(requests[3].op, 'restore_tree');
  await respond(3, {});
  checkLocks(['root', 'child'], []);
  assert.equal(win.tasks.undo.phase, 'unknown');
  win.act(() => {
    win.tasks.expireUndo(previous);
    win.tasks.expireUndo(win.tasks.undo);
  });
  assert.equal(win.tasks.undo.phase, 'unknown');
  win.act(() => {
    win.tasks.complete(child);
    void win.tasks.undoCompletion();
  });
  assert.equal(requests.length, 5);
  assert.equal(requests[4].body, requests[3].body);
  await respond(4, {
    status: 'ok',
    records: [root, child].map((row) => ({ ...row, revision: 3 })),
  });
  checkLocks([], []);
  assert.equal(win.tasks.undo, null);
  assert.equal(receipts.length, 2);
});

test('reopening a recurring task uses the confirmed undo group including its successor', async (t) => {
  const recurring = { ...root, data: { ...root.data, repeat: 'every day' } };
  const { win, requests, respond, checkLocks } = setup(t, [recurring, child, done, independent]);
  win.act(() => win.tasks.complete(recurring));
  const finished = [recurring, child].map((row) => ({
    ...row,
    revision: 2,
    data: { ...row.data, status: 'done' },
  }));
  const successor = { ...recurring, id: 'next' };
  await respond(0, { status: 'ok', records: [...finished, successor] });
  const group = win.tasks.undo;
  const ids = ['root', 'child', 'next'];
  assert.equal(group.phase, 'available');
  win.records = [...finished, successor, done, independent];
  win.redraw();
  win.act(() => {
    win.tasks.complete(finished[0]);
    win.tasks.complete(finished[1]);
    void win.tasks.moveTaskDate(successor, '2027-01-03');
  });
  assert.deepEqual(
    requests.map(({ op }) => op),
    ['complete_tree', 'restore_tree'],
  );
  checkLocks(ids, ids);
  assert.equal(JSON.parse(requests[1].body).mutation_key, group.args.mutation_key);
  await respond(1, {});
  checkLocks(ids, []);
  win.act(() => {
    assert.equal(win.tasks.archiveTask(successor), false);
    void win.tasks.undoCompletion();
  });
  assert.equal(requests[2].body, requests[1].body);
  await respond(2, {
    status: 'ok',
    records: [
      ...[recurring, child].map((row) => ({ ...row, revision: 3 })),
      { ...successor, revision: 2, archived_at: '2027-01-01T12:00:00Z' },
    ],
  });
  checkLocks([], []);
  assert.equal(win.tasks.undo, null);
});

test('an ordinary reopen and a newer recurring revision never reuse an old completion group', async (t) => {
  const { win, requests, respond, checkLocks } = setup(t, [root, child]);
  for (const [index, repeat] of [null, 'every day'].entries()) {
    const row = { ...root, data: { ...root.data, repeat } };
    win.act(() => win.tasks.complete(row));
    const finished = [row, child].map((record) => ({
      ...record,
      revision: 2,
      data: { ...record.data, status: 'done' },
    }));
    await respond(index * 2, { status: 'ok', records: finished });
    const undoKey = win.tasks.undo.args.mutation_key;
    const target = repeat ? { ...finished[0], revision: 3 } : finished[0];
    win.act(() => win.tasks.complete(target));
    checkLocks(['root'], ['root']);
    const request = requests[index * 2 + 1];
    assert.equal(request.op, repeat ? 'restore_tree' : 'update');
    assert.equal(JSON.parse(request.body).expected_revision, target.revision);
    assert.notEqual(JSON.parse(request.body).mutation_key, undoKey);
    await respond(index * 2 + 1, { status: 'error', error: { code: 'REVISION_CONFLICT' } });
    checkLocks([], []);
  }
});

test('moving a section protects even terminal descendants until the move is reconciled', async (t) => {
  const cancelled = task('cancelled', 'done', 'cancelled');
  const { win, requests, respond, checkLocks } = setup(t, [root, child, done, cancelled]);
  const all = ['root', 'child', 'done', 'cancelled'];
  win.act(() => {
    win.tasks.reorderTasks([{ record: root, data: { section_id: 'another' } }]);
    win.tasks.complete(done);
  });
  assert.deepEqual(
    requests.map(({ op }) => op),
    ['move_tree'],
  );
  checkLocks(all, all);
  await respond(0, {});
  checkLocks(all, []);
  const retry = win.tasks.retries.get('root').run;
  win.act(() => {
    assert.equal(win.tasks.archiveTask(cancelled), false);
    void retry();
  });
  assert.equal(requests[1].body, requests[0].body);
  await respond(1, { status: 'ok', records: all.map((id) => ({ id, revision: 2 })) });
  checkLocks([], []);
  assert.equal(win.tasks.ordering, false);
  assert.equal(win.tasks.retries.size, 0);
  // A queued click on the previous Retry must not clear the new ordering operation.
  win.act(() => {
    win.tasks.reorderTasks([{ record: independent, data: { position: 100 } }]);
    void retry();
  });
  assert.equal(win.tasks.ordering, true);
  assert.equal(win.tasks.orderProjection.get('independent').data.position, 100);
  await respond(2, { status: 'ok', record: { ...independent, revision: 2 } });
  assert.equal(win.tasks.ordering, false);
  checkLocks([], []);
});

test('moving dates resumes one exact operation without blocking unrelated tasks', async (t) => {
  const { win, requests, respond, checkLocks } = setup(t, [root, independent]);
  win.act(() => {
    void win.tasks.moveTaskDate(root, '2027-01-03');
  });
  await respond(0, {});
  checkLocks(['root'], []);
  const retry = win.tasks.retries.get('root').run;
  win.act(() => {
    void win.tasks.moveTaskDate(root, '2027-01-04');
    void win.tasks.retryMove('root');
    void win.tasks.retryMove('root');
    void win.tasks.moveTaskDate(independent, '2027-01-04');
  });
  assert.equal(requests.length, 3);
  assert.equal(requests[1].body, requests[0].body);
  await respond(2, { status: 'ok', record: { ...independent, revision: 2 } });
  checkLocks(['root'], ['root']);
  await respond(1, { status: 'ok', record: { ...root, revision: 2 } });
  checkLocks([], []);
  win.act(() => {
    void retry();
  });
  assert.equal(requests.length, 3);
  assert.equal(win.tasks.moves.size, 0);
  assert.equal(win.tasks.retries.size, 0);
});
