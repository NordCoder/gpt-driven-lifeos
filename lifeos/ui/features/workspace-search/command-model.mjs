import { api } from '../../shared/api/client.mjs';
import { taskLists } from '../../../domain/task-lists.mjs';
import { primaryNavigation, secondaryNavigation } from '../../app/navigation.mjs';
export { loadSearchIndex as loadCommandIndex } from './search-model.mjs';
import { searchKinds, searchRecords, normalizeSearch } from './search-model.mjs';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { documentRouteFor } from '../notes/notes-routes.mjs';

export const commandActions = [
  { id: 'new-task', title: 'New task', detail: 'Create', kind: 'Task' },
  { id: 'new-note', title: 'New note', detail: 'Create', kind: 'JournalEntry' },
  { id: 'new-event', title: 'New event', detail: 'Create', kind: 'Event' },
  { id: 'new-project', title: 'New project', detail: 'Create', kind: 'Project' },
];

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

// Keep just the identity in memory. A fresh lookup respects renames, archives and folder locks.
export function rememberSearchResult(previous, entry) {
  if (!entry.record) return previous;
  const { id, kind } = entry.record;
  return [{ id, kind }, ...previous.filter((item) => item.id !== id)].slice(0, 8);
}

export async function loadRecentRecords(recent, request = api) {
  const records = {};
  let failed = false;
  await Promise.all(
    recent.map(async ({ id, kind }) => {
      try {
        const record =
          kind === 'JournalEntry'
            ? await request('note_stat', { id })
            : (await request('get', { id })).record;
        if (record?.id !== id || record.kind !== kind) throw Error();
        if (!record.archived_at) (records[kind] ??= []).push(record);
      } catch (error) {
        if (error?.code === 'AUTH_REQUIRED' || error?.code === 'ACCESS_DENIED') throw error;
        if (error?.code !== 'NOT_FOUND') failed = true;
      }
    }),
  );
  return { records, failed };
}

export function recentSearchResults(recent, records, context = records) {
  return recent.flatMap(({ id, kind }) => {
    const record = records[kind]?.find((row) => row.id === id && !row.archived_at);
    return record ? [recordEntry(record, context)] : [];
  });
}

export function commandResults(query, catalog = {}, index = null, options = {}) {
  const tokens = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  const matches = (entry) => {
    const text = normalizeSearch(entry.title + ' ' + entry.detail);
    return tokens.every((token) => text.includes(token));
  };
  const routes = [...primaryNavigation, ...secondaryNavigation]
    .filter(([route]) => route !== 'search')
    .map(([route, title, icon]) => ({ id: 'route:' + route, title, detail: 'Go to', route, icon }));
  const records = options.sources || mergeSearchSources(catalog, options.loaded, index);
  const category = options.category || 'all';
  const hits = searchRecords(records, query)
    .filter(
      (record) =>
        category === 'projects' ||
        record.kind !== 'Area' ||
        !taskLists.some((list) => list.id === record.id),
    )
    .filter((record) => category === 'all' || searchCategory({ record }) === category)
    .slice(0, 40)
    .map((record) => recordEntry(record, records));
  const commands = [...commandActions, ...routes].filter(matches);
  // Preserve explicit commands, but prefer matching records to incidental routes.
  const exact = commands.filter((entry) => normalizeSearch(entry.title) === tokens.join(' '));
  const rest = commands.filter((entry) => !exact.includes(entry));
  if (category !== 'all' && category !== 'other') return hits;
  return [...exact, ...hits, ...rest];
}
