import { listForRoute } from '../../../domain/task-lists.mjs';
import { vaultScopeOf } from '../../../domain/journal.mjs';
import { retainConfirmedBody } from '../../features/notes/read-document.mjs';
import { parseNotesRoute, parseDocumentRoute } from '../../features/notes/notes-routes.mjs';

// A document response includes the entire index. Retain one per space, never
// an independently editable copy of an earlier document or a protected index.
export function rememberView(cache, view, snapshot) {
  if (view === 'favorites') return;
  const scope = snapshot.noteSpaceRoute;
  if (scope && snapshot.folderLocks?.length) {
    cache.delete(scope);
    return;
  }
  cache.set(scope || view, snapshot);
}

export function forgetView(cache, view) {
  cache.delete(view);
  const id = parseDocumentRoute(view);
  if (!id) return;
  for (const [key, snapshot] of cache) {
    if (snapshot.records?.JournalEntry?.some((note) => note.id === id)) cache.delete(key);
  }
}

/**
 * Apply confirmed server records, never optimistic copies of a write request.
 * Keep the existing route scoping policy and remove archived rows.
 */
export function mergeConfirmedRecords(current, items, view, resolvedNoteSpace = null) {
  const next = { ...current };
  const noteSpace = parseNotesRoute(resolvedNoteSpace || view);
  const documentId = parseDocumentRoute(view);
  for (const item of items || []) {
    if (!item || !next[item.kind]) continue;
    const list = next[item.kind];
    const existing = list.find((row) => row.id === item.id);
    // A replayed mutation may return a receipt older than the displayed record.
    if (existing && existing.revision > item.revision) continue;
    const archivedView = view === 'archive';
    const scope = noteSpace && vaultScopeOf(item);
    const relevant =
      (!documentId || noteSpace || (item.kind === 'JournalEntry' && item.id === documentId)) &&
      (!noteSpace || (scope?.type === noteSpace.type && scope.ownerId === noteSpace.ownerId)) &&
      (!view.startsWith('area:') || item.area_id === view.slice(5)) &&
      (!view.startsWith('project:') || item.project_id === view.slice(8)) &&
      (!view.startsWith('collection:') || item.collection_id === view.slice(11)) &&
      (!view.startsWith('subject:') || item.data?.subject_id === view.slice(8));
    if (existing) {
      const moved =
        !relevant &&
        (listForRoute(view) || noteSpace || /^(project|collection|subject):/.test(view));
      const updated = retainConfirmedBody(item, existing) || item;
      next[item.kind] =
        Boolean(item.archived_at) !== archivedView || moved
          ? list.filter((row) => row.id !== item.id)
          : list.map((row) => (row.id === item.id ? updated : row));
    } else if (relevant && Boolean(item.archived_at) === archivedView) {
      next[item.kind] = [item, ...list];
    }
  }
  return next;
}

// A second edit immediately after a confirmed write must use its new revision,
// even before the background route query finishes.
export function mergeSelectedRecords(state, items) {
  const next = {};
  for (const key of ['area', 'project', 'goal', 'subject', 'collection', 'noteOwner']) {
    const current = state[key];
    if (!current) continue;
    const updated = items.find((item) => item?.id === current.id && item.kind === current.kind);
    if (updated && updated.revision >= current.revision) next[key] = updated;
  }
  return next;
}
