import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildDomBundle } from './test-ui-bundle.mjs';

const bundle = buildDomBundle({
  stdin: {
    contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';
      import {AreasPage} from './lifeos/ui/pages/areas/AreasPage.jsx';
      import {RecordTableView} from './lifeos/ui/widgets/record-views/RecordTableView.jsx';
      const root = createRoot(document.querySelector('main'));
      window.mount = props => flushSync(() => root.render(props.areas ? <AreasPage {...props}/> : <RecordTableView {...props}/>));
      window.actSync = flushSync;
    `,
    resolveDir: process.cwd(),
    loader: 'jsx',
  },
});

test('Browse directories preserve records, hierarchy, filters and create actions', (t) => {
  const { window } = new JSDOM('<main/>', {
    runScripts: 'outside-only',
    url: 'https://lifeos.test/lifeos',
  });
  t.after(() => window.close());
  window.eval(bundle);
  const find = (selector) => window.document.querySelector(selector);
  const click = (name) => window.actSync(() => find('button[aria-label="' + name + '"]').click());
  const calls = [];
  const handlers = { onOpen: (...args) => calls.push(args), onAdd: (kind) => calls.push(kind) };
  const area = { id: 'a', title: 'Study', data: { status: 'active' } };
  window.mount({ ...handlers, areas: [area] });
  assert.equal(find('.browse-card .browse-row').textContent, 'Study');
  click('Study');
  click('New area');
  const child = {
    id: 'c',
    title: 'Nested',
    project_id: 'p',
    data: { status: 'active', progress: 32 },
  };
  const records = {
    Project: [
      { id: 'p', title: 'Parent', data: { status: 'active' } },
      child,
      { id: 'x', title: 'Closed', data: { status: 'completed' } },
    ],
  };
  const props = { ...handlers, records, kind: 'Project', partial: { Project: true } };
  window.mount(props);
  assert.match(find('.warning').textContent, /250/);
  assert.match(find('.animated-disclosure .browse-row').textContent, /32%/);
  click('Collapse Parent');
  assert.equal(find('.animated-disclosure').getAttribute('aria-hidden'), 'true');
  click('Expand Parent');
  click('Nested');
  click('New project');
  assert.deepEqual(calls, [['Area', area], 'Area', ['Project', child], 'Project']);
  assert.equal(calls[2][1], child);
  const select = find('select');
  window.actSync(() => {
    select.value = 'completed';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  assert.equal(find('.browse-card').textContent, 'Closedcompleted');
  window.actSync(() => {
    select.value = 'all';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  window.mount({ ...props, query: 'Nested' });
  assert.equal(find('.browse-row').getAttribute('aria-label'), 'Nested');

  const metric = {
    id: 'm',
    title: 'Reading',
    data: { value: 0, unit: 'pages', date: '2026-03-01' },
  };
  window.mount({ ...handlers, kind: 'Metric', records: { Metric: [metric] } });
  assert.equal(find('.browse-row small').textContent, '0 pages 2026-03-01');
  click('Reading');
  assert.equal(calls.at(-1)[1], metric);
  window.mount({
    ...handlers,
    kind: 'Collection',
    records: { Collection: [{ id: 'collection', title: 'Courses', data: { fields: [{}, {}] } }] },
  });
  assert.equal(find('.collection-view .browse-row small').textContent, '2 fields');
});
