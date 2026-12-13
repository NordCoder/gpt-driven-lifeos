const ID = /^los_[a-f0-9]{32}$/;
const pathOf = (note) => [note.data?.folder, note.title].filter(Boolean).join('/');
const active = (notes) => notes.filter((note) => note.kind === 'JournalEntry' && !note.archived_at);

export function resolveNoteLink(notes, target) {
  const value = target.trim();
  const candidates = active(notes);
  if (ID.test(value)) return candidates.find((note) => note.id === value) || null;
  const matches = candidates.filter((note) => note.title === value || pathOf(note) === value);
  return matches.length === 1 ? matches[0] : null;
}

export function suggestNoteLinks(notes, query) {
  const value = query.trim().toLocaleLowerCase();
  return active(notes)
    .filter((note) => pathOf(note).toLocaleLowerCase().includes(value))
    .sort((a, b) => pathOf(a).localeCompare(pathOf(b)))
    .slice(0, 12)
    .map((note) => ({
      target: note.id,
      label: note.title,
      detail: note.data?.folder || 'Documents',
    }));
}
