const KEY = 'lifeos.saved-filters.v1';
export const defaultFilter = Object.freeze({
  mode: 'all',
  label: '',
  project: '',
  status: '',
  priority: '',
  query: '',
  sort: 'manual',
});
const modes = new Set([
  'all',
  'overdue',
  'undated',
  'waiting',
  'quick',
  'today',
  'scheduled',
  'deadline',
]);
const priorities = new Set(['', 'urgent', 'high', 'normal', 'low']);
const sorts = new Set(['manual', 'title', 'priority', 'deadline', 'scheduled']);

export function normalizeFilter(value = {}) {
  value = value && typeof value === 'object' ? value : {};
  const text = (input, max) => (typeof input === 'string' ? input.slice(0, max) : '');
  return {
    mode: modes.has(value.mode) ? value.mode : 'all',
    label: text(value.label, 1000),
    project:
      ['inbox', 'no-project'].includes(value.project) ||
      /^los_[a-f0-9]{32}$/.test(value.project || '')
        ? value.project
        : '',
    status: text(value.status, 80).toLowerCase(),
    priority: priorities.has(value.priority) ? value.priority : '',
    query: text(value.query, 300).trim(),
    sort: sorts.has(value.sort) ? value.sort : 'manual',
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

export function filterIsActive(settings) {
  const value = normalizeFilter(settings);
  return Object.keys(defaultFilter).some(
    (key) => key !== 'sort' && value[key] !== defaultFilter[key],
  );
}

export function filterSettingsEqual(first, second) {
  const a = normalizeFilter(first);
  const b = normalizeFilter(second);
  return Object.keys(defaultFilter).every((key) => a[key] === b[key]);
}

export function updateSavedFilterCriteria(filters, id, settings) {
  return filters.map((filter) =>
    filter.id === id ? { ...filter, settings: normalizeFilter(settings) } : filter,
  );
}

export function filterNameError(filters, name, exceptId) {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean || clean.length > 80) return 'Enter a filter name (1–80 characters).';
  if (
    filters.some(
      (filter) =>
        filter.id !== exceptId &&
        filter.name.trim().toLocaleLowerCase() === clean.toLocaleLowerCase(),
    )
  )
    return 'A saved filter already uses this name.';
  return '';
}
