import { createNoteSaveController } from './note-draft.mjs';
import { noteDraftStorage, readNoteDrafts, writeNoteDrafts } from './note-draft-storage.mjs';

/** Own document drafts for the authenticated page lifetime, not a route.
 * Recover unsent user-authored Markdown on reload within the same tab. */
export function createNoteDraftRegistry({
  onConfirmed = () => {},
  eventTarget = typeof window === 'undefined' ? null : window,
  storage = noteDraftStorage(),
  ...controllerOptions
} = {}) {
  const entries = new Map();
  const listeners = new Set();
  let detached = [];
  let dirtyIds = new Set();
  let warning = false;
  let storageWarning = false;
  let disposed = false;

  function beforeUnload(event) {
    event.preventDefault();
    event.returnValue = '';
  }

  function remove(entry) {
    entry.unsubscribe();
    entry.controller.dispose();
    entries.delete(entry.id);
  }

  function refresh() {
    for (const entry of entries.values()) {
      if (!entry.active && entry.controller.getSnapshot().phase === 'clean') remove(entry);
    }
    const pending = [...entries.values()].filter(
      ({ controller }) => controller.getSnapshot().phase !== 'clean',
    );
    const persisted = writeNoteDrafts(
      storage,
      pending
        .filter(({ privateNote }) => !privateNote)
        .map(({ id, title, controller }) => ({ id, title, checkpoint: controller.checkpoint() })),
    );
    const next = pending
      .filter((entry) => !entry.active)
      .map(({ id, title, controller }) => ({ id, title, controller }));
    const dirtyChanged =
      dirtyIds.size !== pending.length || pending.some(({ id }) => !dirtyIds.has(id));
    if (dirtyChanged) dirtyIds = new Set(pending.map(({ id }) => id));
    const warn = dirtyIds.size > 0;
    if (warn !== warning) {
      warning = warn;
      if (warn) eventTarget?.addEventListener('beforeunload', beforeUnload);
      else eventTarget?.removeEventListener('beforeunload', beforeUnload);
    }
    const nextStorageWarning = warn && !persisted;
    const changed =
      detached.length !== next.length ||
      next.some((entry, i) => entry.id !== detached[i].id || entry.title !== detached[i].title);
    const warningChanged = nextStorageWarning !== storageWarning;
    if (changed) detached = next;
    storageWarning = nextStorageWarning;
    if (changed || warningChanged || dirtyChanged) for (const listener of listeners) listener();
  }

  function makeEntry(record, active, recovered = null) {
    const controller = createNoteSaveController(record, {
      ...controllerOptions,
      recovered,
      onConfirmed: (receipt) => {
        if (!disposed) onConfirmed(receipt);
      },
    });
    const entry = {
      id: record.id,
      title: record.title,
      active,
      controller,
      unsubscribe: controller.subscribe(refresh),
    };
    entries.set(record.id, entry);
    return entry;
  }

  for (const saved of readNoteDrafts(storage)) {
    if (!entries.has(saved.id)) makeEntry(saved.checkpoint.confirmed, false, saved.checkpoint);
  }
  refresh();

  return {
    open(record, privateNote = false) {
      let entry = entries.get(record.id);
      if (!entry) entry = makeEntry(record, true);
      entry.privateNote = privateNote;
      entry.active = true;
      entry.title = record.title;
      entry.controller.observe(record);
      entry.controller.resume();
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
    getDirtyIds: () => dirtyIds,
    getStorageWarning: () => storageWarning,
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
