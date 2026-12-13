import { NOTE_SCOPE_FIELDS } from '../../../domain/journal.mjs';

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
