import { useState } from 'react';
import { readAll } from '../../shared/api/pagination.mjs';

// Keep extra pages local to history. A workspace refresh replaces the initial
// cursors, invalidating both previous pages and any request still in flight.
export function useHistoryPages(records, initial, areaId) {
  const [stored, set] = useState(null);
  const state =
    stored?.initial === initial && stored?.areaId === areaId && stored
      ? stored
      : { initial, areaId, extra: {}, cursors: initial || {} };
  const merged = { ...records };
  for (const [kind, extra] of Object.entries(state.extra)) {
    const current = records[kind] || [];
    const ids = new Set(current.map((row) => row.id));
    merged[kind] = [...current, ...extra.filter((row) => !ids.has(row.id))];
  }
  async function load() {
    if (state.busy) return;
    const pending = { ...state, busy: true, error: false };
    set(pending);
    try {
      const pages = await Promise.all(
        Object.entries(state.cursors).map(async ([kind, cursor]) => [
          kind,
          await readAll({ kind, ...(areaId && { area_id: areaId }) }, { cursor }),
        ]),
      );
      const extra = { ...state.extra },
        cursors = {};
      for (const [kind, page] of pages) {
        const ids = new Set(merged[kind].map((row) => row.id));
        extra[kind] = [...(extra[kind] || []), ...page.items.filter((row) => !ids.has(row.id))];
        if (page.next_cursor) cursors[kind] = page.next_cursor;
      }
      set((prev) => (prev === pending ? { initial, areaId, extra, cursors } : prev));
    } catch {
      set((prev) => (prev === pending ? { ...state, error: true } : prev));
    }
  }
  return {
    records: merged,
    more: !!Object.keys(state.cursors).length,
    load,
    error: state.error,
    busy: state.busy,
  };
}
