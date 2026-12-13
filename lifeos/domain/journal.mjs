// Logical paths, never filesystem names or R2 keys.
export function validFolder(path) {
  if (typeof path !== 'string' || path.length > 240) return false;
  const parts = path.split('/');
  return (
    parts.length <= 12 &&
    parts.every(
      (part) =>
        part &&
        part.trim() === part &&
        part !== '.' &&
        part !== '..' &&
        !/[\\\p{Cc}\p{Cf}]/u.test(part),
    )
  );
}
export function tagsOf(raw) {
  return [
    ...new Set(
      (raw || '')
        .split(',')
        .map((tag) => tag.trim().normalize('NFC').replace(/^#/, '').toLowerCase())
        .filter(Boolean),
    ),
  ];
}
export function validTags(raw) {
  return (
    typeof raw === 'string' &&
    raw.length <= 500 &&
    !/[\p{Cc}\p{Cf}]/u.test(raw) &&
    tagsOf(raw).length <= 30 &&
    tagsOf(raw).every((tag) => tag.length <= 60)
  );
}
export function journalIndex(records, folder, tag, query) {
  const folders = new Set(),
    tags = new Set();
  const phrase = query.trim().normalize('NFC').toLowerCase();
  const notes = records
    .filter((note) => {
      const { folder: path, tags: raw, body, date } = note.data;
      if (path) {
        const parts = path.split('/');
        parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join('/')));
      }
      const labels = tagsOf(raw);
      labels.forEach((label) => tags.add(label));
      return (
        (!folder || path === folder || path?.startsWith(folder + '/')) &&
        (!tag || labels.includes(tag)) &&
        [note.title, body, path, date, raw].some((text) =>
          text?.normalize('NFC').toLowerCase().includes(phrase),
        )
      );
    })
    .sort(
      (a, b) =>
        b.data.date.localeCompare(a.data.date) ||
        b.updated_at.localeCompare(a.updated_at) ||
        a.id.localeCompare(b.id),
    );
  return { folders: [...folders].sort(), tags: [...tags].sort(), notes };
}

// Existing links remain the source of truth. A document has exactly one
// primary space even when a legacy record also carries broader context.
export const NOTE_SCOPE_FIELDS = Object.freeze([
  Object.freeze({ type: 'task', field: 'task_id', target: 'Task', data: true }),
  Object.freeze({ type: 'subject', field: 'subject_id', target: 'CollectionRecord', data: true }),
  Object.freeze({ type: 'project', field: 'project_id', target: 'Project', data: false }),
  Object.freeze({ type: 'area', field: 'area_id', target: 'Area', data: false }),
]);

export const NOTE_SCOPES = Object.freeze(['journal', ...NOTE_SCOPE_FIELDS.map(({ type }) => type)]);

export function noteScopeOf(note) {
  return note?.kind === 'JournalEntry' ? vaultScopeOf(note) : null;
}

export function vaultScopeOf(note) {
  if (!['JournalEntry', 'NoteFolder'].includes(note?.kind)) return null;
  for (const { type, field, data } of NOTE_SCOPE_FIELDS) {
    const ownerId = (data ? note.data : note)?.[field];
    if (ownerId != null) return { type, ownerId };
  }
  return { type: 'journal', ownerId: null };
}

export function noteScopeSource(type, ownerId = null) {
  if (!NOTE_SCOPES.includes(type)) throw new TypeError('Invalid note scope');
  if (type === 'journal') {
    if (ownerId !== null) throw new TypeError('Journal has no owner');
    return { kind: 'JournalEntry', note_scope: type };
  }
  if (typeof ownerId !== 'string' || !/^los_[a-f0-9]{32}$/.test(ownerId))
    throw new TypeError('Invalid note owner');
  return { kind: 'JournalEntry', note_scope: type, note_owner_id: ownerId };
}

export function noteDefaults(type, ownerId = null) {
  noteScopeSource(type, ownerId);
  const scope = NOTE_SCOPE_FIELDS.find((entry) => entry.type === type);
  if (!scope) return {};
  return scope.data ? { data: { [scope.field]: ownerId } } : { [scope.field]: ownerId };
}

export function noteFolderSource(type, ownerId = null) {
  return { ...noteScopeSource(type, ownerId), kind: 'NoteFolder' };
}

export const MAX_FOLDER_MOVE_RECORDS = 50;

export function pathWithin(path, root) {
  return typeof path === 'string' && (path === root || path.startsWith(root + '/'));
}

export function relocatedFolderPath(path, source, destination) {
  if (
    !validFolder(source) ||
    !validFolder(destination) ||
    pathWithin(destination, source) ||
    pathWithin(source, destination) ||
    !pathWithin(path, source)
  )
    return null;
  const next = destination + path.slice(source.length);
  return validFolder(next) ? next : null;
}
