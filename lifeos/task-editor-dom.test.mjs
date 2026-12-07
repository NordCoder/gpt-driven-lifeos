import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {JSDOM} from 'jsdom';

const bundle = buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import TaskEditor from './lifeos/ui/task-editor.jsx';
      window.__mount = (props, el) => createRoot(el).render(React.createElement(TaskEditor, props));
    `,
    resolveDir: process.cwd(),
    loader: 'jsx',
  },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  write: false,
}).outputFiles[0].text;

const tick = () => new Promise(resolve => setTimeout(resolve, 150));

test('task editor registers window listeners once, keeps Escape/outside behaviour', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://lifeos.test/lifeos#tasks',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  const {window} = dom;
  const document = window.document;
  globalThis.window = window;
  globalThis.document = document;
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: window.navigator});

  let keydownAdds = 0;
  let pointerAdds = 0;
  const originalWindowAdd = window.addEventListener.bind(window);
  const originalDocumentAdd = document.addEventListener.bind(document);
  window.addEventListener = (type, ...rest) => {
    if (type === 'keydown') keydownAdds += 1;
    return originalWindowAdd(type, ...rest);
  };
  document.addEventListener = (type, ...rest) => {
    if (type === 'pointerdown') pointerAdds += 1;
    return originalDocumentAdd(type, ...rest);
  };

  let closes = 0;
  const root = document.getElementById('root');
  window.eval(bundle);
  window.__mount({record: null, defaults: {}, taskRecords: [], projects: [], sections: [], onClose: () => { closes += 1; }, onSubmit: () => {}}, root);
  await tick();

  assert.equal(keydownAdds, 1, 'keydown listener registered once on mount');
  assert.equal(pointerAdds, 1, 'pointerdown listener registered once on mount');

  const textarea = document.querySelector('#task-editor-title');
  assert.ok(textarea, 'title textarea rendered');
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  for (const value of ['W', 'Wr', 'Wri', 'Writ', 'Write']) {
    setValue.call(textarea, value);
    textarea.dispatchEvent(new window.Event('input', {bubbles: true}));
    await tick();
  }

  assert.equal(keydownAdds, 1, 'typing must not re-register the keydown listener');
  assert.equal(pointerAdds, 1, 'typing must not re-register the pointerdown listener');

  const dateButton = document.querySelector('button[aria-label="Date"]');
  assert.ok(dateButton, 'date tool button rendered');
  dateButton.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));
  await tick();
  assert.ok(document.querySelector('#quick-add-date-popover'), 'date popover opens');

  window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await tick();
  assert.equal(closes, 0, 'first Escape closes the popover, not the editor');
  assert.equal(document.querySelector('#quick-add-date-popover'), null, 'popover closed');

  window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await tick();
  assert.equal(closes, 1, 'second Escape closes the editor');

  document.body.dispatchEvent(new window.Event('pointerdown', {bubbles: true}));
  await tick();
  assert.equal(closes, 2, 'outside pointerdown closes the editor');
});
