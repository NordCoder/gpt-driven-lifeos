import { createNoteSaveController } from './note-draft.mjs';

/** Own document drafts for the authenticated page lifetime, not a route.
 * Keep unsent private content in memory only, never local/session storage. */
export function createNoteDraftRegistry({
  onConfirmed = () => {},
  eventTarget = typeof window === 'undefined' ? null : window,
  ...controllerOptions
} = {}) {
  const entries = new Map();
  const listeners = new Set();
  let detached = [];
  let warning = false;
  let disposed = false;

  function beforeUnload(event) {
    event.preventDefault();
    event.returnValue = '';
  }

  function remove(entry) {
    entry.unsubscribe();
    entry.controller.stopTimer();
    entries.delete(entry.id);
  }

  function refresh() {
    for (const entry of entries.values()) {
      if (!entry.active && entry.controller.getSnapshot().phase === 'clean') remove(entry);
    }
    const next = [...entries.values()]
      .filter((entry) => !entry.active && entry.controller.getSnapshot().phase !== 'clean')
      .map(({ id, title, controller }) => ({ id, title, controller }));
    const warn = [...entries.values()].some(
      ({ controller }) => controller.getSnapshot().phase !== 'clean',
    );
    if (warn !== warning) {
      warning = warn;
      if (warn) eventTarget?.addEventListener('beforeunload', beforeUnload);
      else eventTarget?.removeEventListener('beforeunload', beforeUnload);
    }
    if (
      detached.length !== next.length ||
      next.some((entry, i) => entry.id !== detached[i].id || entry.title !== detached[i].title)
    ) {
      detached = next;
      for (const listener of listeners) listener();
    }
  }

  return {
    open(record) {
      let entry = entries.get(record.id);
      if (!entry) {
        const controller = createNoteSaveController(record, {
          ...controllerOptions,
          onConfirmed: (receipt) => {
            if (!disposed) onConfirmed(receipt);
          },
        });
        entry = {
          id: record.id,
          title: record.title,
          active: true,
          controller,
          unsubscribe: controller.subscribe(refresh),
        };
        entries.set(record.id, entry);
      }
      entry.active = true;
      entry.title = record.title;
      entry.controller.observe(record);
      refresh();
      return entry.controller;
    },
    close(id) {
      const entry = entries.get(id);
      if (!entry) return;
      entry.active = false;
      refresh();
      // Flush a normal local draft on navigation. Unknown outcomes require
      // deliberate replay; never launch a new request to replace one.
      if (entry.controller.getSnapshot().phase === 'dirty') void entry.controller.save();
    },
    isDirty(id) {
      const entry = entries.get(id);
      return Boolean(entry && entry.controller.getSnapshot().phase !== 'clean');
    },
    getSnapshot: () => detached,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    discard(id) {
      const entry = entries.get(id);
      if (
        !entry ||
        entry.active ||
        !['dirty', 'error', 'conflict'].includes(entry.controller.getSnapshot().phase)
      )
        return false;
      remove(entry);
      refresh();
      return true;
    },
    dispose() {
      disposed = true;
      for (const entry of entries.values()) remove(entry);
      if (warning) eventTarget?.removeEventListener('beforeunload', beforeUnload);
      warning = false;
      detached = [];
      listeners.clear();
    },
  };
}
