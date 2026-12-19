import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDomBundle } from './test-ui-bundle.mjs';
import { createRequestWindow } from './test-request-window.mjs';

const bundle = buildDomBundle({
  stdin: {
    contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {useHistoryPages} from './lifeos/ui/pages/finance/useHistoryPages.mjs';
      window.IS_REACT_ACT_ENVIRONMENT = true;
      window.act = React.act;
      function History({ areaId, initial }) {
        window.pages = useHistoryPages(window.records, initial, areaId);
        return null;
      }
      const root = createRoot(document.getElementById('root'));
      window.unmount = () => React.act(() => root.unmount());
      window.show = (areaId, initial) => React.act(() =>
        root.render(<React.StrictMode><History areaId={areaId} initial={initial} /></React.StrictMode>)
      );`,
    resolveDir: process.cwd(),
    loader: 'jsx',
  },
});

function setup(t) {
  const { win, requests } = createRequestWindow(t);
  win.records = { Income: [{ id: 'existing' }], Expense: [] };
  win.eval(bundle);
  const respond = (index, payload) => win.act(async () => requests[index].finish(payload));
  const load = () =>
    win.act(() => {
      void win.pages.load();
    });
  return { win, requests, respond, load };
}

function page(...ids) {
  return { status: 'ok', next_cursor: null, items: ids.map((id) => ({ id })) };
}

test('ledger uses one request per cursor and discards late results after switching area', async (t) => {
  const { win, requests, respond, load } = setup(t);
  const cursors = { Income: 'first' };
  win.show('a', cursors);
  const click = win.pages.load;
  win.act(() => {
    void click();
    void click();
  });
  assert.equal(requests.length, 1);
  assert.equal(JSON.parse(requests[0].body).area_id, 'a');
  assert.equal(win.pages.busy, true);
  win.show('b', cursors);
  assert.equal(requests[0].signal.aborted, true);
  load();
  assert.equal(requests.length, 2);
  assert.equal(JSON.parse(requests[1].body).area_id, 'b');
  await respond(1, page('existing', 'only-b', 'only-b'));
  await respond(0, { ...page('only-a'), next_cursor: 'obsolete' });
  assert.equal(requests.length, 2);
  assert.deepEqual(
    Array.from(win.pages.records.Income, (row) => row.id),
    ['existing', 'only-b'],
  );
  assert.equal(win.pages.more, false);
  assert.equal(Boolean(win.pages.busy), false);
  win.show('a', cursors);
  assert.equal(win.pages.more, true);
  assert.equal(Boolean(win.pages.busy), false);
  load();
  win.show('a', { Income: 'refreshed' });
  assert.equal(requests[2].signal.aborted, true);
  load();
  assert.equal(JSON.parse(requests[3].body).cursor, 'refreshed');
  win.unmount();
  win.unmount = null;
  assert.equal(requests[3].signal.aborted, true);
});

test('one failed source cancels its sibling and retains both cursors for a clean retry', async (t) => {
  const { win, requests, respond, load } = setup(t);
  win.show(null, { Income: 'i', Expense: 'e' });
  load();
  assert.equal(requests.length, 2);
  await respond(0, { status: 'error', error: { code: 'DATABASE_UNAVAILABLE' } });
  assert.equal(win.pages.error, true);
  assert.equal(requests[1].signal.aborted, true);
  await respond(1, { ...page('stale'), next_cursor: 'obsolete' });
  assert.equal(requests.length, 2);
  assert.deepEqual(win.pages.records, win.records);
  load();
  assert.deepEqual(
    requests.map((r) => JSON.parse(r.body).cursor),
    ['i', 'e', 'i', 'e'],
  );
  await respond(2, page('income'));
  await respond(3, page('expense'));
  assert.equal(win.pages.more, false);
  assert.equal(Boolean(win.pages.error), false);
  assert.deepEqual(
    Array.from(win.pages.records.Income, (row) => row.id),
    ['existing', 'income'],
  );
  assert.deepEqual(
    Array.from(win.pages.records.Expense, (row) => row.id),
    ['expense'],
  );
});
