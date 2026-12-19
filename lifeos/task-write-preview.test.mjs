import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildDomBundle } from './test-ui-bundle.mjs';
import {
  previewWorkspace,
  taskWritePreview,
} from './ui/features/task-editor/model/task-write-preview.mjs';

const original = {
  id: 'existing',
  kind: 'Task',
  revision: 3,
  title: 'Same',
  data: { status: 'todo', priority: 'high' },
};
const workspace = { active: 'inbox', loadedView: 'inbox', records: { Task: [original] } };

test('only a receipt supplies a real task ID and newer snapshots win over previews', () => {
  const operation = {
    view: 'inbox',
    op: 'create',
    args: { title: 'Same', data: { status: 'todo' }, mutation_key: 'key' },
  };
  const draft = taskWritePreview(operation, [original]);
  const pending = previewWorkspace(workspace, [draft]);
  assert.deepEqual(
    pending.records.Task.map((row) => row.id),
    ['pending:key', original.id],
  );
  assert.equal(workspace.records.Task.length, 1);
  const refreshed = { ...workspace, records: { Task: [original, { ...original, id: 'server' }] } };
  assert.equal(previewWorkspace(refreshed, [draft]), refreshed);
  const other = { ...workspace, active: 'tasks', loadedView: 'tasks' };
  assert.equal(previewWorkspace(other, [draft]), other);
  const scoped = taskWritePreview(
    { ...operation, args: { ...operation.args, project_id: 'project' } },
    [],
  );
  assert.equal(previewWorkspace(workspace, [scoped]), workspace);
  const patch = taskWritePreview({
    view: 'inbox',
    op: 'update',
    args: { id: original.id, expected_revision: 3, title: 'Updated', data: { priority: 'low' } },
  });
  assert.equal(previewWorkspace(workspace, [patch]).records.Task[0].data.status, 'todo');
  assert.equal(previewWorkspace(workspace, [patch]).records.Task[0].title, 'Updated');
  assert.equal(original.data.priority, 'high');
  const current = { ...original, revision: 4, title: 'From server' };
  assert.equal(
    previewWorkspace({ ...workspace, records: { Task: [current] } }, [patch]).records.Task[0],
    current,
  );
  assert.equal(taskWritePreview({ op: 'move_tree' }), null);
});

function setupInlineEditor(t) {
  const bundle = buildDomBundle({
    stdin: {
      contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {useInlineTaskCreation} from './lifeos/ui/features/task-editor/model/useInlineTaskCreation.mjs';
      window.IS_REACT_ACT_ENVIRONMENT = true;
      window.act = React.act;
      function Harness({active}) {
        window.editor=useInlineTaskCreation({active,resolve:window.resolveDefaults,applyRecords:window.apply,refresh:window.refresh,onNotice:()=>{}});
        return null;
      }
      const root=createRoot(document.getElementById('root'));
      window.route = active => React.act(() => root.render(
        <React.StrictMode><Harness active={active} /></React.StrictMode>
      ));
      window.unmount = () => React.act(() => root.unmount());`,
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    runScripts: 'outside-only',
    url: 'https://lifeos.test/lifeos',
  });
  const win = dom.window;
  // Async act posts to MessageChannel. JSDOM does not supply or close Node ports.
  const channels = [];
  win.MessageChannel = class extends MessageChannel {
    constructor() {
      super();
      channels.push(this);
    }
  };
  t.after(() => {
    win.unmount();
    win.close();
    for (const { port1, port2 } of channels) {
      port1.close();
      port2.close();
    }
  });
  const resolutions = [];
  win.resolveDefaults = (value) => {
    resolutions.push(value);
    return value;
  };
  const requests = [],
    receipts = [];
  let refreshes = 0;
  win.fetch = (_, options) =>
    new Promise((resolve) =>
      requests.push({
        body: options.body,
        finish: (payload) => resolve({ ok: true, status: 200, json: async () => payload }),
      }),
    );
  win.apply = (rows, view) => receipts.push([rows[0].id, view]);
  win.refresh = () => refreshes++;
  win.eval(bundle);
  win.route('inbox');
  assert.equal(win.editor.active, 'inbox');
  return { win, requests, receipts, resolutions, refreshes: () => refreshes };
}

test('React strict mode resolves each new inline draft once, including batched open and edit', (t) => {
  const { win, resolutions } = setupInlineEditor(t);
  const scope = { project_id: 'p' };
  win.act(() => {
    win.editor.open('add', scope);
    win.editor.open('other', {});
    win.editor.openEdit('edit', original);
  });
  const drafts = win.editor.drafts;
  assert.deepEqual(resolutions, [scope, {}]);
  assert.deepEqual(
    [...drafts.values()].map((draft) => draft.generation),
    [1, 2, 3],
  );
  assert.equal(drafts.get('add').defaults.project_id, 'p');
  assert.equal(drafts.get('edit').record, original);
  win.act(() => win.editor.open('add', { project_id: 'other' }));
  assert.equal(win.editor.drafts, drafts);
  assert.deepEqual(resolutions, [scope, {}]);
});

test('inline editor projects before receipt, resumes next draft, retries exact request and rolls back conflicts', async (t) => {
  const { win, requests, receipts, refreshes } = setupInlineEditor(t);
  win.act(() => win.editor.open('add', {}));
  assert.ok(win.editor.drafts.has('add'));
  const first = win.editor.drafts.get('add');
  const submit = () => win.editor.submit('add', { title: 'Create', data: {}, keepAdding: true });
  win.act(() => {
    submit();
    submit();
  });
  assert.equal(win.editor.previews.length, 1);
  const second = win.editor.drafts.get('add');
  assert.notEqual(first.defaults.inlineScope, second.defaults.inlineScope);
  assert.equal(requests.length, 1);
  assert.equal(receipts.length, 0);
  assert.equal(win.editor.previews[0].id, 'pending:' + JSON.parse(requests[0].body).mutation_key);
  win.route('tasks');
  assert.equal(win.editor.active, 'tasks');
  await win.act(async () => requests[0].finish({}));
  assert.equal(win.editor.pending?.phase, 'unknown');
  assert.equal(win.editor.previews.length, 0);
  assert.equal(win.editor.drafts.get('add'), first);
  win.act(() => {
    win.editor.retry();
    win.editor.retry();
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body, requests[0].body);
  await win.act(async () => requests[1].finish({ status: 'ok', record: { id: 'canonical' } }));
  assert.equal(win.editor.pending, null);
  assert.equal(win.editor.drafts.get('add'), second);
  assert.deepEqual(receipts, [['canonical', 'inbox']]);
  win.act(() => win.editor.openEdit('edit', original));
  assert.ok(win.editor.drafts.has('edit'));
  win.act(() => win.editor.submit('edit', { title: 'Edited', data: { status: 'todo' } }));
  assert.equal(win.editor.previews.length, 1);
  assert.equal(win.editor.drafts.has('edit'), false);
  assert.equal(JSON.parse(requests[2].body).expected_revision, 3);
  await win.act(async () =>
    requests[2].finish({ status: 'error', error: { code: 'REVISION_CONFLICT' } }),
  );
  assert.equal(win.editor.drafts.get('edit')?.error, 'REVISION_CONFLICT');
  assert.equal(win.editor.previews.length, 0);
  assert.equal(receipts.length, 1);
  assert.equal(refreshes(), 2);
});
