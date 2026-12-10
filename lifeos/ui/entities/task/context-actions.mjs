import { useLayoutEffect, useState } from 'react';

// The originating view owns availability and mutation semantics. Publish its
// latest committed commands, and invalidate them when the row disappears.
export function createTaskActionSource() {
  let snapshot = null;
  const listeners = new Set();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(next) {
      snapshot = next;
      for (const listener of listeners) listener();
    },
  };
}

export function useTaskContextActions(record, actions, disabled) {
  const [source] = useState(createTaskActionSource);
  useLayoutEffect(() => {
    source.publish({
      id: record.id,
      revision: record.revision,
      actions: disabled ? [] : actions,
    });
  });
  useLayoutEffect(() => () => source.publish(null), [source]);
  return source;
}

export const emptyTaskActionSource = {
  getSnapshot: () => null,
  subscribe: () => () => {},
};

export function taskContextActions(snapshot, record) {
  return snapshot?.id === record.id && snapshot.revision === record.revision
    ? snapshot.actions
    : [];
}

export function resolveTaskContextAction(snapshot, record, path) {
  let items = taskContextActions(snapshot, record);
  for (const [index, label] of path.entries()) {
    const item = items.find((action) => action.label === label);
    if (!item || item.disabled) return null;
    if (item.children) items = item.children;
    else return index === path.length - 1 && item.onSelect ? item : null;
  }
  return null;
}
