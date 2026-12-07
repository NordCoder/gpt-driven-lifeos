/**
 * Apply confirmed server records, never optimistic copies of a write request.
 * Keep the existing route scoping policy and remove archived rows.
 */
export function mergeConfirmedRecords(current, items, view) {
  const next = { ...current };
  for (const item of items || []) {
    if (!item || !next[item.kind]) continue;
    const list = next[item.kind];
    const existing = list.find((row) => row.id === item.id);
    // A replayed mutation may return a receipt older than the displayed record.
    if (existing && existing.revision > item.revision) continue;
    const relevant =
      (!view.startsWith('area:') || item.area_id === view.slice(5)) &&
      (!view.startsWith('project:') || item.project_id === view.slice(8)) &&
      (!view.startsWith('collection:') || item.collection_id === view.slice(11)) &&
      (!view.startsWith('subject:') || item.data?.subject_id === view.slice(8));
    if (existing) {
      const moved = !relevant && /^(project|collection|subject):/.test(view);
      next[item.kind] =
        item.archived_at || moved
          ? list.filter((row) => row.id !== item.id)
          : list.map((row) => (row.id === item.id ? item : row));
    } else if (relevant && !item.archived_at) {
      next[item.kind] = [item, ...list];
    }
  }
  return next;
}
