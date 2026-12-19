import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindWorkspaceShortcuts } from './ui/app/shortcuts.mjs';

test('desktop commands distinguish physical Right Alt, AltGr, lost focus and text entry', () => {
  const handlers = new Map(),
    actions = [];
  let modal = false,
    desktop = true;
  const target = {
    addEventListener: (type, fn) => handlers.set(type, fn),
    removeEventListener: (type, fn) => {
      if (handlers.get(type) === fn) handlers.delete(type);
    },
    matchMedia: () => ({ matches: desktop }),
    document: { querySelector: () => modal },
  };
  const dispose = bindWorkspaceShortcuts(target, {
    search: () => actions.push('search'),
    quickAdd: () => actions.push('task'),
  });
  const press = (code, options = {}) => {
    let prevented = false;
    handlers.get('keydown')({
      code,
      preventDefault: () => {
        prevented = true;
      },
      ...options,
    });
    return prevented;
  };
  const input = { closest: () => true };
  press('AltLeft');
  assert.equal(press('KeyF', { altKey: true }), false);
  press('AltRight');
  assert.equal(press('KeyF', { altKey: true, key: 'а' }), true);
  assert.equal(press('KeyF', { altKey: true, repeat: true }), false);
  assert.equal(press('KeyF', { altKey: true, ctrlKey: true, target: input }), false);
  handlers.get('blur')();
  assert.equal(press('KeyF', { altKey: true }), false);
  assert.equal(press('KeyK', { ctrlKey: true, isComposing: true }), false);
  assert.equal(press('KeyK', { metaKey: true }), true);
  assert.equal(press('KeyQ', { target: input }), false);
  modal = true;
  assert.equal(press('KeyQ'), false);
  modal = false;
  assert.equal(press('KeyQ'), true);
  desktop = false;
  press('AltRight');
  assert.equal(press('KeyF', { altKey: true }), false);
  handlers.get('keyup')({ code: 'AltRight' });
  dispose();
  assert.equal(handlers.size, 0);
  assert.deepEqual(actions, ['search', 'search', 'task']);
});

test('Undo respects native editing, layouts, dialogs and absent receipts', () => {
  let keydown, modal = false, calls = 0;
  const target = {
    addEventListener(type, handler) {
      if (type === 'keydown') keydown = handler;
    },
    removeEventListener() {},
    document: { querySelector: () => modal },
  };
  const actions = { undo: null };
  const dispose = bindWorkspaceShortcuts(target, actions);
  function press(options = {}) {
    let prevented = false;
    keydown({
      key: 'z',
      code: 'KeyZ',
      ctrlKey: true,
      preventDefault() { prevented = true; },
      ...options,
    });
    return prevented;
  }
  assert.equal(press(), false);
  actions.undo = () => { calls++; };
  assert.equal(press(), true);
  assert.equal(press({ metaKey: true, ctrlKey: false }), true);
  assert.equal(press({ key: 'я' }), true);
  assert.equal(press({ key: 'y' }), false);
  assert.equal(press({ code: 'KeyY', key: 'z' }), true);
  for (const modifier of ['shiftKey', 'altKey', 'isComposing', 'repeat', 'defaultPrevented']) {
    assert.equal(press({ [modifier]: true }), false);
  }
  assert.equal(press({ target: { closest: () => true } }), false);
  modal = true;
  assert.equal(press(), false);
  assert.equal(calls, 4);
  dispose();
});
