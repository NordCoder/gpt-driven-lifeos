import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { isTaskDragSurface, touchTaskDragProps } from './ui/features/task-sections/task-drag-surface.mjs';

test('only the root title or inline metadata can start a task drag', () => {
  const dom = new JSDOM(`<div id="root">
    <div class="task-row" data-task-id="parent">
      <button class="task-row-check"><span id="check">check</span></button>
      <button class="task-row-title"><span id="name">Name</span><span id="meta">Date</span></button>
    </div>
    <div class="task-row" data-task-id="child"><button class="task-row-title" id="child">Child</button></div>
    <button id="toggle">Toggle</button>
  </div>`);
  const el = (id) => dom.window.document.getElementById(id);
  for (const id of ['name', 'meta'])
    assert.equal(isTaskDragSurface(el(id), el('root'), 'parent'), true);
  for (const id of ['check', 'child', 'toggle'])
    assert.equal(isTaskDragSurface(el(id), el('root'), 'parent'), false);
  let starts = 0;
  let prevented = 0;
  const drag = { listeners: { onTouchStart: () => starts++ } };
  const handlers = touchTaskDragProps(drag, 'parent');
  for (const target of ['check', 'name', 'child', 'meta']) {
    const event = { target: el(target), currentTarget: el('root'), preventDefault: () => prevented++ };
    handlers.onTouchStart(event);
    handlers.onContextMenu(event);
  }
  assert.equal(starts, 2);
  assert.equal(prevented, 2);
  assert.deepEqual(touchTaskDragProps(drag, 'parent', { disabled: true }), {});
  dom.window.close();
});

test('Week passive metadata is draggable but completion and retry are not', () => {
  const dom = new JSDOM(`<article class="week-view-task" data-task-id="w" id="week">
    <button class="week-view-title" id="title">Title</button>
    <button id="complete">Complete</button>
    <div class="week-view-task-meta"><span id="date">Date</span><button id="retry">Retry</button></div>
  </article>`);
  const el = (id) => dom.window.document.getElementById(id);
  for (const id of ['title', 'date'])
    assert.equal(isTaskDragSurface(el(id), el('week'), 'w', true), true);
  for (const id of ['complete', 'retry'])
    assert.equal(isTaskDragSurface(el(id), el('week'), 'w', true), false);
  dom.window.close();
});
