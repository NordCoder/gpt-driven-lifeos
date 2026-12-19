import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildDomBundle } from './test-ui-bundle.mjs';

test('search shares pending pages between categories and cancels all reads when closed', (t) => {
  const bundle = buildDomBundle({
    stdin: {
      contents: `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { useCommandIndex } from './lifeos/ui/features/workspace-search/useCommandIndex.mjs';
        window.IS_REACT_ACT_ENVIRONMENT = true;
        const dialog = { current: { open: true } };
        const recent = [{ id: 'one', kind: 'Task' }, { id: 'two', kind: 'JournalEntry' }];
        function Test({ category }) {
          useCommandIndex(dialog, recent, category);
          return null;
        }
        const root = createRoot(document.querySelector('main'));
        window.show = (category) => React.act(() => root.render(
          <React.StrictMode><Test category={category} /></React.StrictMode>
        ));
        window.closeSearch = () => React.act(() => root.unmount());
      `,
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
  });
  const { window } = new JSDOM('<main></main>', {
    runScripts: 'outside-only',
    url: 'https://lifeos.test/lifeos',
  });
  t.after(() => window.close());
  const calls = [];
  window.fetch = (url, { body, signal }) =>
    new Promise((_, reject) => {
      const op = url.split('/').at(-1);
      const kind = JSON.parse(body).kind;
      calls.push({ op, kind, signal });
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  window.eval(bundle);
  window.show('tasks');
  const current = calls.filter((call) => !call.signal?.aborted);
  assert.deepEqual(
    current.map((call) => call.op),
    ['get', 'note_stat', 'list'],
  );
  const page = current.find((call) => call.kind === 'Task');
  assert.ok(page);
  window.show('all');
  window.show('tasks');
  const pending = calls.filter((call) => !call.signal?.aborted);
  assert.deepEqual(
    pending.filter((call) => call.kind === 'Task'),
    [page],
  );
  assert.ok(pending.some((call) => call.kind === 'Project'));
  window.closeSearch();
  assert.ok(calls.every((call) => call.signal?.aborted));
});
