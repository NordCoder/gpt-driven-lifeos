import { primaryNavigation, secondaryNavigation } from '../../app/navigation.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { searchKinds, searchRecords, normalizeSearch } from './search-model.mjs';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { documentRouteFor } from '../notes/notes-routes.mjs';

export const commandActions = [
  { id: 'new-task', title: 'New task', detail: 'Create', kind: 'Task' },
  { id: 'new-note', title: 'New journal entry', detail: 'Create', kind: 'JournalEntry' },
  { id: 'new-event', title: 'New event', detail: 'Create', kind: 'Event' },
  { id: 'new-project', title: 'New project', detail: 'Create', kind: 'Project' },
];

export async function loadCommandIndex(list = readAll) {
  const sources = await Promise.allSettled(searchKinds.map((kind) => list({ kind })));
  const records = {};
  const partial = [];
  const failed = [];
  sources.forEach((result, index) => {
    const kind = searchKinds[index];
    if (result.status === 'fulfilled') {
      records[kind] = result.value.items;
      if (result.value.partial) partial.push(kind);
    } else failed.push(kind);
  });
  return { records, partial, failed };
}

export const searchCategories = [
  ['all', 'All'],
  ['tasks', 'Tasks'],
  ['projects', 'Projects'],
  ['other', 'Other'],
];

export function searchCategory(entry) {
  if (entry.record?.kind === 'Task') return 'tasks';
  if (entry.record?.kind === 'Project' || entry.record?.kind === 'Area') return 'projects';
  return 'other';
}

export function mergeSearchSources(catalog = {}, loaded = {}, index = null) {
  const records = {};
  for (const kind of searchKinds) {
    const immediate = new Map(
      [...(catalog[kind] || []), ...(loaded[kind] || [])].map((record) => [record.id, record]),
    );
    if (index?.records?.[kind]) {
      if (!index.partial?.includes(kind)) immediate.clear();
      for (const record of index.records[kind]) immediate.set(record.id, record);
    }
    records[kind] = [...immediate.values()];
  }
  return records;
}

function recordEntry(record, records) {
  const detail =
    record.kind === 'Task'
      ? 'Task · ' + taskDestination(record, records).label
      : kindLabels[record.kind] || record.kind;
  const route = documentRouteFor(record);
  return {
    id: 'record:' + record.id,
    title: record.title,
    detail,
    record,
    ...(route ? { route } : {}),
  };
}

// Keep only identifiers; resolve records again when opening the palette.
export function rememberSearchResult(previous, entry) {
  if (!entry.record) return previous;
  return [entry.id, ...previous.filter((id) => id !== entry.id)].slice(0, 8);
}

export function recentSearchResults(recent, records) {
  const byId = new Map(
    Object.values(records)
      .flat()
      .filter((record) => !record.archived_at)
      .map((record) => ['record:' + record.id, record]),
  );
  return recent.flatMap((id) => {
    const record = byId.get(id);
    return record ? [recordEntry(record, records)] : [];
  });
}

export function commandResults(query, catalog = {}, index = null, options = {}) {
  const tokens = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  const matches = (entry) =>
    tokens.every((token) => normalizeSearch(entry.title + ' ' + entry.detail).includes(token));
  const routes = [...primaryNavigation, ...secondaryNavigation, ['finance', 'Finance']]
    .filter(([route]) => route !== 'search')
    .map(([route, title]) => ({ id: 'route:' + route, title, detail: 'Go to', route }));
  const records = mergeSearchSources(catalog, options.loaded, index);
  const category = options.category || 'all';
  const hits = searchRecords(records, query)
    .map((record) => recordEntry(record, records))
    .filter((entry) => category === 'all' || searchCategory(entry) === category)
    .slice(0, 40);
  const commands = [...commandActions, ...routes].filter(matches);
  // Preserve explicit commands, but prefer matching records to incidental routes.
  const exact = commands.filter((entry) => normalizeSearch(entry.title) === tokens.join(' '));
  const rest = commands.filter((entry) => !exact.includes(entry));
  if (category !== 'all' && category !== 'other') return hits;
  return [...exact, ...hits, ...rest];
}
