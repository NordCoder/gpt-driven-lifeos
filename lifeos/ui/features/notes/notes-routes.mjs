import { NOTE_SCOPE_FIELDS, noteScopeOf } from '../../../domain/journal.mjs';

/** A contextual route is an identity, not a title or a filesystem path. */
export function parseNotesRoute(route) {
  if (route === 'journal') return { type: 'journal', ownerId: null };
  const match = /^notes:(area|project|subject|task):(los_[a-f0-9]{32})$/.exec(route);
  return match ? { type: match[1], ownerId: match[2] } : null;
}

export function notesRouteFor(owner) {
  const scope = NOTE_SCOPE_FIELDS.find(({ target }) => target === owner?.kind);
  return scope && /^los_[a-f0-9]{32}$/.test(owner.id)
    ? 'notes:' + scope.type + ':' + owner.id
    : null;
}

export function parseDocumentRoute(route) {
  return /^note:(los_[a-f0-9]{32})$/.exec(route)?.[1] || null;
}

export function documentRouteFor(record) {
  return record?.kind === 'JournalEntry' &&
    !record.archived_at &&
    /^los_[a-f0-9]{32}$/.test(record.id)
    ? 'note:' + record.id
    : null;
}

export function noteSpaceRoute(record) {
  const scope = noteScopeOf(record);
  return scope?.ownerId ? 'notes:' + scope.type + ':' + scope.ownerId : 'journal';
}

export function isNotesRoute(route) {
  return Boolean(parseNotesRoute(route) || parseDocumentRoute(route));
}

export function notesExitRoute(scope, owner) {
  const space = parseNotesRoute(scope);
  if (!space?.ownerId || owner?.id !== space.ownerId || owner.archived_at) return 'browse';
  if (space.type !== 'task') return space.type + ':' + owner.id;
  if (owner.project_id) return 'project:' + owner.project_id;
  if (owner.data?.subject_id) return 'subject:' + owner.data.subject_id;
  if (owner.area_id) return 'area:' + owner.area_id;
  return 'inbox';
}
