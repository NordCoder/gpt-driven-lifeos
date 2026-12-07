import { primaryNavigation, secondaryNavigation } from '../../app/navigation.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { searchKinds, searchRecords } from './search-model.mjs';

export const commandActions = [
  { id: 'capture', title: 'Quick capture', detail: 'Thought, note or link', action: 'capture' },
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

export function commandResults(query, catalog = {}, index = null) {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = (entry) =>
    tokens.every((token) => (entry.title + ' ' + entry.detail).toLocaleLowerCase().includes(token));
  const routes = [...primaryNavigation, ...secondaryNavigation, ['finance', 'Finance']]
    .filter(([route]) => route !== 'search')
    .map(([route, title]) => ({ id: 'route:' + route, title, detail: 'Go to', route }));
  const records = { ...catalog, ...(index?.records || {}) };
  const hits = searchRecords(records, query)
    .slice(0, 40)
    .map((record) => ({
      id: 'record:' + record.id,
      title: record.title,
      detail: record.kind,
      record,
    }));
  return [...commandActions.filter(matches), ...routes.filter(matches), ...hits];
}
