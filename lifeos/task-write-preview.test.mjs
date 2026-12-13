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

test('inline editor projects before receipt, resumes next draft, retries exact request and rolls back conflicts', async (t) => {
  const bundle = buildDomBundle({
    stdin: {
      contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {useInlineTaskCreation} from './lifeos/ui/features/task-editor/model/useInlineTaskCreation.mjs';
      function Harness({active}) {
        window.editor=useInlineTaskCreation({active,resolve:value=>value,applyRecords:window.apply,refresh:window.refresh,onNotice:()=>{}});
        return null;
      }
      const root=createRoot(document.getElementById('root'));
      window.route=active=>root.render(React.createElement(Harness,{active}));`,
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    runScripts: 'outside-only',
    url: 'https://lifeos.test/lifeos',
  });
  t.after(() => dom.window.close());
  const win = dom.window;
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
  async function waitFor(fn) {
    for (let i = 0; i < 100; i++) {
      if (fn(win.editor)) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail(String(fn));
  }
  win.route('inbox');
  await waitFor((editor) => editor?.active === 'inbox');
  win.editor.open('add', {});
  await waitFor((editor) => editor.drafts.has('add'));
  const first = win.editor.drafts.get('add');
  const submit = () => win.editor.submit('add', { title: 'Create', data: {}, keepAdding: true });
  submit();
  submit();
  await waitFor((editor) => editor.previews.length === 1);
  const second = win.editor.drafts.get('add');
  assert.notEqual(first.defaults.inlineScope, second.defaults.inlineScope);
  assert.equal(requests.length, 1);
  assert.equal(receipts.length, 0);
  assert.equal(win.editor.previews[0].id, 'pending:' + JSON.parse(requests[0].body).mutation_key);
  win.route('tasks');
  await waitFor((editor) => editor.active === 'tasks');
  requests[0].finish({});
  await waitFor((editor) => editor.pending?.phase === 'unknown');
  assert.equal(win.editor.previews.length, 0);
  assert.equal(win.editor.drafts.get('add'), first);
  win.editor.retry();
  win.editor.retry();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body, requests[0].body);
  requests[1].finish({ status: 'ok', record: { id: 'canonical' } });
  await waitFor((editor) => !editor.pending);
  assert.equal(win.editor.drafts.get('add'), second);
  assert.deepEqual(receipts, [['canonical', 'inbox']]);
  win.editor.openEdit('edit', original);
  await waitFor((editor) => editor.drafts.has('edit'));
  win.editor.submit('edit', { title: 'Edited', data: { status: 'todo' } });
  await waitFor((editor) => editor.previews.length === 1);
  assert.equal(win.editor.drafts.has('edit'), false);
  assert.equal(JSON.parse(requests[2].body).expected_revision, 3);
  requests[2].finish({ status: 'error', error: { code: 'REVISION_CONFLICT' } });
  await waitFor((editor) => editor.drafts.get('edit')?.error === 'REVISION_CONFLICT');
  assert.equal(win.editor.previews.length, 0);
  assert.equal(receipts.length, 1);
  assert.equal(refreshes, 2);
});
