import { mergeConfirmedRecords } from './record-cache.mjs';

const KINDS = ['Task', 'Event', 'Area', 'Project'];
const ROUTES = {
  inbox: ['Task'],
  week: ['Task'],
  today: ['Task', 'Event'],
  areas: ['Area'],
  projects: ['Project'],
};

// Only unscoped, bounded, authenticated reads can seed these views. The
// cache belongs to one workspace mount, never browser storage or a worker.
export function createWorkspacePrefetch({ list, now = Date.now }) {
  const sources = new Map();
  const pending = new Map();
  let generation = 0;

  function read(source, mode = 'foreground') {
    const { kind } = source;
    if ((!KINDS.includes(kind) && kind !== 'Routine') || Object.keys(source).length !== 1)
      return list(source);
    const previous = pending.get(kind);
    // Explicit catalog refreshes keep their own generation. Foreground
    // navigation can join a pending speculative or catalog read.
    if (previous && (mode === 'warm' || (mode === 'foreground' && previous.shareable)))
      return previous.promise;
    const version = generation;
    const entry = { shareable: mode !== 'foreground', promise: null };
    entry.promise = Promise.resolve()
      .then(() => list(source))
      .then((result) => {
        if (generation === version && pending.get(kind) === entry)
          sources.set(kind, { ...result, syncedAt: now() });
        return result;
      })
      .finally(() => {
        if (pending.get(kind) === entry) pending.delete(kind);
      });
    pending.set(kind, entry);
    return entry.promise;
  }

  function warm() {
    return Promise.allSettled(
      KINDS.filter((kind) => !sources.has(kind) && !pending.has(kind)).map((kind) =>
        read({ kind }, 'warm'),
      ),
    );
  }

  function snapshot(view) {
    const kinds = Object.hasOwn(ROUTES, view) ? ROUTES[view] : null;
    if (!kinds || !sources.has(kinds[0])) return null;
    const available = kinds.filter((kind) => sources.has(kind));
    if (view === 'today' && sources.has('Routine')) available.push('Routine');
    const records = Object.fromEntries(available.map((kind) => [kind, sources.get(kind).items]));
    return {
      records,
      partial: Object.fromEntries(available.map((kind) => [kind, sources.get(kind).partial])),
      pendingKinds: kinds.filter((kind) => !sources.has(kind)),
      syncedAt: Math.min(...available.map((kind) => sources.get(kind).syncedAt)),
      ...(view === 'areas' && { areas: records.Area }),
    };
  }

  function invalidate(items) {
    generation++;
    pending.clear();
    if (!items) {
      sources.clear();
      return;
    }
    // A confirmed mutation updates already-known sources immediately, without
    // claiming that an unseen source was completely loaded.
    for (const [kind, source] of sources) {
      const records = mergeConfirmedRecords({ [kind]: source.items }, items, 'inbox');
      sources.set(kind, { ...source, items: records[kind] });
    }
  }

  return { read, readCatalog: (source) => read(source, 'catalog'), warm, snapshot, invalidate };
}
