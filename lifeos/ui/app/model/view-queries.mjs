import { api, LifeOSApiError } from '../../shared/api/client.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import {
  chooseHomePage,
  queryDashboard,
} from '../../features/dynamic-workspace/query-dashboard.mjs';
import { searchKinds } from '../../features/workspace-search/search-model.mjs';
import { recordKindByView } from '../../shared/config/record-kinds.mjs';

const kindsByView = {
  home: ['Task', 'WorkspacePage'],
  today: ['Task', 'Event'],
  inbox: ['Capture', 'Task'],
  search: searchKinds,
  calendar: ['Task', 'Event'],
  collections: ['Collection'],
  areas: ['Area'],
  finance: ['Expense', 'Income'],
  integrations: [
    'ContextDocument',
    'ExternalReference',
    'IntegrationState',
    'IntegrationOperation',
  ],
  automations: ['AutomationRun'],
};

export async function querySubject(subjectId, list = readAll) {
  const [tasks, notes] = await Promise.all([
    list({ kind: 'Task', subject_id: subjectId }),
    list({ kind: 'JournalEntry', subject_id: subjectId }),
  ]);
  return { tasks, notes };
}

async function queryKinds(kinds, filters, list) {
  const results = await Promise.all(kinds.map((kind) => list({ kind, ...filters })));
  return {
    records: Object.fromEntries(kinds.map((kind, index) => [kind, results[index].items])),
    partial: Object.fromEntries(kinds.map((kind, index) => [kind, results[index].partial])),
  };
}

async function queryArea(areaId, expandedSubjects, request, list) {
  const { record: area } = await request('get', { id: areaId });
  const title = area?.title?.trim() || '';
  if (!/^(уч[её]ба|study)$/iu.test(title)) {
    const kinds = /^(финансы|finance)$/iu.test(title) ? ['Task', 'Expense', 'Income'] : ['Task'];
    return { area, ...(await queryKinds(kinds, { area_id: areaId }, list)) };
  }

  const tables = await list({ kind: 'Collection', area_id: areaId });
  const matches = tables.items.filter((item) => item.title === 'Предметы');
  if (matches.length > 1) {
    throw new LifeOSApiError('AMBIGUOUS_SUBJECT_COLLECTION');
  }
  const collection = matches[0] || null;
  const rows = collection
    ? await list({ kind: 'CollectionRecord', collection_id: collection.id })
    : { items: [], partial: false };
  const ids = [...expandedSubjects()].filter((id) => rows.items.some((row) => row.id === id));
  const details = await Promise.all(ids.map((id) => querySubject(id, list)));

  return {
    area,
    collection,
    records: {
      Task: details.flatMap((entry) => entry.tasks.items),
      JournalEntry: details.flatMap((entry) => entry.notes.items),
      CollectionRecord: rows.items,
      Collection: tables.items,
    },
    partial: {
      Task: details.some((entry) => entry.tasks.partial),
      JournalEntry: details.some((entry) => entry.notes.partial),
      CollectionRecord: rows.partial,
      Collection: tables.partial,
    },
  };
}

/**
 * A route query has no React state, cache writes or navigation side effects.
 * Dependencies are injectable so tests can model slow and failing requests.
 */
export async function queryView(
  view,
  { expandedSubjects = () => [], request = api, list = readAll } = {},
) {
  if (view === 'activity') {
    const result = await request('activity', { limit: 30 });
    return {
      records: {},
      partial: {},
      activity: { items: result.items, cursor: result.next_cursor },
    };
  }
  if (view.startsWith('page:')) {
    const { record } = await request('get', { id: view.slice(5) });
    const dashboard = await queryDashboard(record, { list });
    return { dashboard, records: {}, partial: {} };
  }
  if (view.startsWith('subject:')) {
    const id = view.slice(8);
    const [result, { tasks, notes }] = await Promise.all([
      request('get', { id }),
      querySubject(id, list),
    ]);
    const subject = result.record;
    const collection = subject?.collection_id
      ? (await request('get', { id: subject.collection_id })).record
      : null;
    return {
      subject,
      collection,
      records: { Task: tasks.items, JournalEntry: notes.items },
      partial: { Task: tasks.partial, JournalEntry: notes.partial },
    };
  }
  if (view.startsWith('goal:')) {
    const [goal, state] = await Promise.all([
      request('get', { id: view.slice(5) }),
      queryKinds(['Project'], {}, list),
    ]);
    return { goal: goal.record, ...state };
  }
  if (view.startsWith('project:')) {
    const id = view.slice(8);
    const [project, state] = await Promise.all([
      request('get', { id }),
      queryKinds(['Task'], { project_id: id }, list),
    ]);
    return { project: project.record, ...state };
  }
  if (view.startsWith('area:')) {
    return queryArea(view.slice(5), expandedSubjects, request, list);
  }
  if (view.startsWith('collection:')) {
    const id = view.slice(11);
    const [collection, state] = await Promise.all([
      request('get', { id }),
      queryKinds(['CollectionRecord'], { collection_id: id }, list),
    ]);
    return { collection: collection.record, ...state };
  }

  // Share identical sources only within this load, never across refresh generations.
  const sources = new Map();
  const read = (source) => {
    const key = JSON.stringify(Object.entries(source).sort(([a], [b]) => a.localeCompare(b)));
    if (!sources.has(key))
      sources.set(
        key,
        Promise.resolve().then(() => list(source)),
      );
    return sources.get(key);
  };
  const state = await queryKinds(kindsByView[view] || [recordKindByView[view] || 'Task'], {}, read);
  if (view === 'home') {
    const choice = chooseHomePage(state.records.WorkspacePage, state.partial.WorkspacePage);
    return {
      ...state,
      homeChoice: choice,
      ...(choice.page ? { dashboard: await queryDashboard(choice.page, { list: read }) } : {}),
    };
  }
  return {
    ...state,
    ...(state.records.Collection && { collections: state.records.Collection }),
    ...(state.records.Area && { areas: state.records.Area }),
  };
}
