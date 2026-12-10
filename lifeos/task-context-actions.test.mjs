import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTaskActionSource,
  taskContextActions,
  resolveTaskContextAction,
} from './ui/entities/task/context-actions.mjs';

test('task context commands follow the latest committed origin snapshot', () => {
  const source = createTaskActionSource();
  const record = { id: 'a', revision: 1 };
  let updates = 0;
  let invoked = 0;
  const unsubscribe = source.subscribe(() => updates++);
  const old = { label: 'Move task up', onSelect: () => invoked++ };
  source.publish({ ...record, actions: [old] });
  assert.equal(resolveTaskContextAction(source.getSnapshot(), record, [old.label]), old);
  const latest = { ...old, onSelect: () => invoked += 10 };
  source.publish({ ...record, actions: [latest] });
  resolveTaskContextAction(source.getSnapshot(), record, [old.label]).onSelect();
  assert.equal(invoked, 10);
  assert.deepEqual(taskContextActions(source.getSnapshot(), { ...record, revision: 2 }), []);
  assert.deepEqual(taskContextActions(source.getSnapshot(), { ...record, id: 'b' }), []);
  source.publish(null);
  assert.equal(resolveTaskContextAction(source.getSnapshot(), record, [old.label]), null);
  unsubscribe();
  source.publish(null);
  assert.equal(updates, 3);
});

test('missing, disabled and incomplete command paths cannot execute', () => {
  const record = { id: 'a', revision: 1 };
  const leaf = { label: 'Tomorrow', onSelect() {} };
  const group = { label: 'Schedule in week', children: [leaf] };
  const snapshot = { ...record, actions: [group] };
  assert.equal(resolveTaskContextAction(snapshot, record, [group.label, leaf.label]), leaf);
  assert.equal(resolveTaskContextAction(snapshot, record, [group.label]), null);
  assert.equal(resolveTaskContextAction(snapshot, record, [group.label, leaf.label, 'extra']), null);
  assert.equal(resolveTaskContextAction(snapshot, record, [group.label, 'Yesterday']), null);
  assert.equal(resolveTaskContextAction({ ...snapshot, actions: [{ ...group, disabled: true }] }, record, [group.label, leaf.label]), null);
  assert.equal(resolveTaskContextAction({ ...snapshot, actions: [{ ...group, children: [{ ...leaf, disabled: true }] }] }, record, [group.label, leaf.label]), null);
});
