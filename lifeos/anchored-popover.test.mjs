import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mountAnchoredPopover } from './ui/shared/ui/anchored-popover.mjs';

function fixture(t) {
  const { window } = new JSDOM('<button>Open</button><div>Menu</div>');
  t.after(() => window.close());
  const button = window.document.querySelector('button');
  const panel = window.document.querySelector('div');
  button.getBoundingClientRect = () => ({ top: 540, bottom: 580, left: 180, right: 220 });
  button.getClientRects = () => [button.getBoundingClientRect()];
  let height = 100;
  Object.defineProperties(panel, {
    offsetWidth: { value: 140 },
    scrollHeight: { get: () => height },
  });

  const frames = new Map();
  let next = 0;
  let notify;
  window.requestAnimationFrame = (action) => {
    frames.set(++next, action);
    return next;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  window.ResizeObserver = class {
    constructor(callback) {
      notify = callback;
    }
    observe() {}
    disconnect() {
      notify = null;
    }
  };
  return {
    button,
    panel,
    window,
    frames,
    resize(value) {
      height = value;
      notify?.();
    },
    paint() {
      const queued = [...frames.values()];
      frames.clear();
      for (const action of queued) action();
    },
  };
}

test('menus position on mount and coalesce resize notifications without resizing in the observer', (t) => {
  const f = fixture(t);
  const close = mountAnchoredPopover(f.button, f.panel, { align: 'end' });
  assert.equal(f.panel.style.left, '80px');
  assert.equal(f.panel.style.top, '588px');
  f.resize(250);
  f.resize(300);
  assert.equal(f.panel.style.top, '588px');
  assert.equal(f.frames.size, 1);
  f.paint();
  assert.equal(f.panel.style.top, '230px');
  assert.ok(f.panel.hasAttribute('data-above'));
  close();
});

test('closing disconnects observers, scroll tracking and any queued frame', (t) => {
  const f = fixture(t);
  const close = mountAnchoredPopover(f.button, f.panel);
  f.resize(300);
  close();
  assert.equal(f.frames.size, 0);
  f.resize(400);
  f.window.dispatchEvent(new f.window.Event('scroll'));
  f.paint();
  assert.equal(f.panel.style.top, '588px');
});

test('a portaled panel detects an inert trigger even if its dimensions do not change', async (t) => {
  const f = fixture(t);
  const hidden = t.mock.fn();
  const close = mountAnchoredPopover(f.button, f.panel, { onAnchorHidden: hidden });
  f.button.parentElement.setAttribute('inert', '');
  await Promise.resolve();
  assert.equal(hidden.mock.callCount(), 1);
  close();
});

test('inline option panels stay in flow without the native popover API', (t) => {
  const f = fixture(t);
  f.panel.showPopover = undefined;
  const close = mountAnchoredPopover(f.button, f.panel, { inlineFallback: true });
  assert.equal(close, undefined);
  assert.equal(f.panel.hasAttribute('style'), false);
  assert.equal(f.panel.hasAttribute('popover'), false);
});
