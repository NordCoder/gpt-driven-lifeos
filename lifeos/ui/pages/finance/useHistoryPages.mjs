import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readAll } from '../../shared/api/pagination.mjs';

function newRows(existing, page) {
  const ids = new Set(existing.map((row) => row.id));
  const additions = [];
  for (const row of page) {
    if (ids.has(row.id)) continue;
    ids.add(row.id);
    additions.push(row);
  }
  return additions;
}

function mergePages(records, extra) {
  if (!Object.keys(extra).length) return records;
  const merged = { ...records };
  for (const [kind, page] of Object.entries(extra)) {
    const current = records[kind] || [];
    merged[kind] = [...current, ...newRows(current, page)];
  }
  return merged;
}

// Extra pages belong to one area and one snapshot of the initial cursors.
export function useHistoryPages(records, initial, areaId) {
  const first = useMemo(() => ({ areaId, extra: {}, cursors: initial || {} }), [initial, areaId]);
  const [stored, set] = useState(null);
  const state = stored?.first === first ? stored : first;
  const merged = useMemo(() => mergePages(records, state.extra), [records, state.extra]);
  const more = Object.keys(state.cursors).length > 0;
  const active = useRef(null);

  useLayoutEffect(() => {
    const scope = { first, request: null };
    active.current = scope;
    return () => {
      active.current = null;
      scope.request?.abort();
    };
  }, [first]);

  async function load() {
    const scope = active.current;
    if (scope?.first !== first || scope.request || !more || state.busy) return;
    const controller = new AbortController();
    scope.request = controller;
    const pending = { ...state, first, busy: true, error: false };
    set(pending);
    try {
      const pages = await Promise.all(
        Object.entries(state.cursors).map(async ([kind, cursor]) => [
          kind,
          await readAll(
            { kind, ...(areaId && { area_id: areaId }) },
            { cursor, signal: controller.signal },
          ),
        ]),
      );
      if (controller.signal.aborted) return;
      const extra = { ...state.extra };
      const cursors = {};
      for (const [kind, page] of pages) {
        const additions = newRows(merged[kind] || [], page.items);
        extra[kind] = [...(extra[kind] || []), ...additions];
        if (page.next_cursor) cursors[kind] = page.next_cursor;
      }
      set((prev) => (prev === pending ? { first, extra, cursors } : prev));
    } catch {
      if (controller.signal.aborted) return;
      // Preserve both cursors. A partial batch must not consume one source.
      controller.abort();
      set((prev) => (prev === pending ? { ...state, first, error: true } : prev));
    } finally {
      scope.request = null;
    }
  }

  return { records: merged, more, load, error: state.error, busy: state.busy };
}
