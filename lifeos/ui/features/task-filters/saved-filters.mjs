const KEY = 'lifeos.saved-filters.v1';
export const defaultFilter = Object.freeze({
  mode: 'all',
  label: '',
  project: '',
  status: '',
  priority: '',
});
const modes = new Set(['all', 'overdue', 'undated', 'waiting', 'quick', 'today', 'scheduled']);
const priorities = new Set(['', 'urgent', 'high', 'normal', 'low']);

export function normalizeFilter(value = {}) {
  const text = (input, max) => (typeof input === 'string' ? input.slice(0, max) : '');
  return {
    mode: modes.has(value.mode) ? value.mode : 'all',
    label: text(value.label, 1000),
    project:
      value.project === 'inbox' || /^los_[a-f0-9]{32}$/.test(value.project || '')
        ? value.project
        : '',
    status: text(value.status, 80).toLowerCase(),
    priority: priorities.has(value.priority) ? value.priority : '',
  };
}

export function sanitizeSavedFilters(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set();
  return value.slice(0, 40).flatMap((entry) => {
    if (
      !entry ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      entry.id.length > 100 ||
      ids.has(entry.id) ||
      typeof entry.name !== 'string' ||
      !entry.name.trim() ||
      !entry.settings ||
      typeof entry.settings !== 'object'
    )
      return [];
    ids.add(entry.id);
    return [
      {
        id: entry.id,
        name: entry.name.trim().slice(0, 80),
        settings: normalizeFilter(entry.settings),
        favorite: entry.favorite === true,
      },
    ];
  });
}

export function readSavedFilters() {
  try {
    return sanitizeSavedFilters(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return [];
  }
}

export function writeSavedFilters(filters) {
  try {
    localStorage.setItem(KEY, JSON.stringify(sanitizeSavedFilters(filters)));
    return true;
  } catch {
    return false;
  }
}
