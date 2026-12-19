import { api, LifeOSApiError } from '../../shared/api/client.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import {
  chooseHomePage,
  queryDashboard,
} from '../../features/dynamic-workspace/query-dashboard.mjs';
import { resolveAreaView } from '../../pages/areas/area-model.mjs';
import { loadSearchIndex } from '../../features/workspace-search/search-model.mjs';
import { recordKindByView } from '../../shared/config/record-kinds.mjs';
import { queryArchive } from '../../pages/archive/archive-model.mjs';
import {
  NOTE_SCOPE_FIELDS,
  noteScopeOf,
  noteScopeSource,
  noteFolderSource,
  pathWithin,
  vaultScopeOf,
} from '../../../domain/journal.mjs';
import {
  parseNotesRoute,
  parseDocumentRoute,
  noteSpaceRoute,
} from '../../features/notes/notes-routes.mjs';

import { readDocument } from '../../features/notes/read-document.mjs';
import { balanceTitle } from '../../pages/finance/balance.mjs';
import { financeKinds } from '../../../domain/finance.mjs';
import { listForRoute } from '../../../domain/task-lists.mjs';

const kindsByView = {
  browse: [],
  favorites: ['JournalEntry', 'NoteFolder'],
  habits: ['Routine'],
  home: ['Task', 'WorkspacePage'],
  today: ['Task', 'Event', 'Routine'],
  inbox: ['Task'],
  calendar: ['Task', 'Event'],
  collections: ['Collection'],
  areas: ['Area'],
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
  const cursors = Object.fromEntries(
    kinds.flatMap((kind, i) =>
      ['Expense', 'Income'].includes(kind) && results[i].next_cursor
        ? [[kind, results[i].next_cursor]]
        : [],
    ),
  );
  return {
    ...(Object.keys(cursors).length && { historyCursors: cursors }),
    records: Object.fromEntries(kinds.map((kind, index) => [kind, results[index].items])),
    partial: Object.fromEntries(kinds.map((kind, index) => [kind, results[index].partial])),
  };
}

async function withBalance(state, list, scope = {}) {
  const [view, metrics] = await Promise.all([
    state,
    list({ kind: 'Metric', query: balanceTitle, include_archived: true, ...scope }).catch(
      () => null,
    ),
  ]);
  if (!metrics || metrics.partial) return view;
  return { ...view, records: { ...view.records, Metric: metrics.items } };
}

function requireRouteRecord(record, id, kind, code) {
  if (!record || record.id !== id || record.kind !== kind || record.archived_at)
    throw new LifeOSApiError(code);
  return record;
}

async function readHeading(request, id, kind, code, onHeading) {
  const { record } = await request('get', { id });
  requireRouteRecord(record, id, kind, code);
  onHeading?.(record);
  return record;
}

async function queryArea(areaId, expandedSubjects, request, list, onHeading) {
  const area = await readHeading(request, areaId, 'Area', 'AREA_UNAVAILABLE', onHeading);
  const scope = { area_id: areaId };
  const [tables, tasks] = await Promise.all([
    list({ kind: 'Collection', ...scope }),
    list({ kind: 'Task', ...scope }),
  ]);
  // Explicit subject links remain usable even when the collection list is truncated.
  if (
    area.data?.subject_collection_id &&
    !tables.items.some((item) => item.id === area.data.subject_collection_id)
  ) {
    try {
      const { record } = await request('get', { id: area.data.subject_collection_id });
      if (record?.kind === 'Collection' && !record.archived_at && record.area_id === areaId) {
        tables.items = [...tables.items, record];
      }
    } catch {
      // The resolver reports unavailable references without hiding native tasks.
    }
  }
  let choice = resolveAreaView(area, tables);
  // A finance view is discovered from actual scoped records, not its name.
  let finance = { records: {}, partial: {} };
  if (choice.mode === 'finance') {
    finance = await withBalance(queryKinds(financeKinds, scope, list), list, scope);
  } else if (!area.data?.area_view && choice.mode === 'tasks') {
    finance = await queryKinds(financeKinds, scope, list);
    choice = resolveAreaView(area, tables, finance.records);
    if (choice.mode === 'finance') finance = await withBalance(finance, list, scope);
  }
  const collection = choice.collection;
  let subjectRowsError = '';
  const rows = collection
    ? await list({ kind: 'CollectionRecord', collection_id: collection.id }).catch((caught) => {
        subjectRowsError = caught.code || 'Could not load subject collection';
        return { items: [], partial: true };
      })
    : { items: [], partial: false };
  const ids = [...expandedSubjects()].filter((id) => rows.items.some((row) => row.id === id));
  const outcomes = await Promise.allSettled(ids.map((id) => querySubject(id, list)));
  const details = outcomes.flatMap((outcome) =>
    outcome.status === 'fulfilled' ? [outcome.value] : [],
  );
  const subjectErrors = Object.fromEntries(
    outcomes.flatMap((outcome, index) =>
      outcome.status === 'rejected'
        ? [[ids[index], outcome.reason?.code || 'Could not load subject']]
        : [],
    ),
  );
  const taskMap = new Map(tasks.items.map((row) => [row.id, row]));
  for (const detail of details) {
    for (const row of detail.tasks.items) {
      if (!taskMap.has(row.id) || row.revision >= taskMap.get(row.id).revision)
        taskMap.set(row.id, row);
    }
  }

  let dashboard = null;
  let areaDashboardError = '';
  if (area.data?.workspace_page_id) {
    try {
      const { record: page } = await request('get', { id: area.data.workspace_page_id });
      if (page?.id !== area.data.workspace_page_id) throw new LifeOSApiError('PAGE_UNAVAILABLE');
      dashboard = await queryDashboard(page, { list, request });
    } catch (caught) {
      areaDashboardError = caught.code || 'Could not load area workspace';
    }
  }

  return {
    area,
    collection,
    ...(finance.historyCursors && { historyCursors: finance.historyCursors }),
    areaMode: choice.mode,
    areaIssue: choice.issue || subjectRowsError,
    subjectErrors,
    areaDashboardError,
    dashboard,
    records: {
      ...finance.records,
      Task: [...taskMap.values()],
      JournalEntry: details.flatMap((entry) => entry.notes.items),
      CollectionRecord: rows.items,
      Collection: tables.items,
    },
    partial: {
      ...finance.partial,
      Task: tasks.partial || details.some((entry) => entry.tasks.partial),
      JournalEntry: details.some((entry) => entry.notes.partial),
      CollectionRecord: rows.partial,
      Collection: tables.partial,
    },
  };
}

function lockedNote(folders, record) {
  return folders.folder_locks?.some(
    (lock) => lock.locked && pathWithin(record.data?.folder, lock.path),
  );
}

async function queryNoteIndex(type, ownerId, request, list, selected) {
  let noteOwner = null;
  let noteAreaId = null;
  if (ownerId) {
    const expected = NOTE_SCOPE_FIELDS.find((entry) => entry.type === type).target;
    const { record } = await request('get', { id: ownerId });
    // Archived owners retain their notes; only new creation is disabled.
    if (record?.id !== ownerId || record.kind !== expected)
      throw new LifeOSApiError('NOTE_SPACE_UNAVAILABLE');
    noteOwner = record;
    noteAreaId = type === 'area' ? ownerId : record.area_id || null;
    if (type === 'subject' && !noteAreaId && record.collection_id) {
      const { record: collection } = await request('get', { id: record.collection_id });
      if (collection?.kind === 'Collection' && collection.id === record.collection_id)
        noteAreaId = collection.area_id || null;
    }
  }
  async function loadFolders() {
    const folders = await list(noteFolderSource(type, ownerId));
    // A folder may have been locked after the authorized prefix was sent.
    if (selected && lockedNote(folders, selected)) throw new LifeOSApiError('NOTE_UNAVAILABLE');
    return folders;
  }

  const [notes, folders] = await Promise.all([list(noteScopeSource(type, ownerId)), loadFolders()]);
  return { noteOwner, noteAreaId, notes, folders };
}

async function queryNoteView(
  view,
  documentId,
  { request, list, isCurrent, onNotePreview, cachedDocument },
) {
  let opening = null;
  if (documentId) {
    opening = await request('get', { id: documentId, note_window: true });
    if (isCurrent && !isCurrent()) throw new LifeOSApiError('NOTE_UNAVAILABLE');
    requireRouteRecord(opening.record, documentId, 'JournalEntry', 'NOTE_UNAVAILABLE');
  }
  const spaceRoute = opening ? noteSpaceRoute(opening.record) : view;
  const noteScope = parseNotesRoute(spaceRoute);
  if (!noteScope) throw new LifeOSApiError('NOTE_SPACE_UNAVAILABLE');
  const { type, ownerId } = noteScope;
  let reading = true;
  const [{ noteOwner, noteAreaId, notes, folders }, document] = await Promise.all([
    queryNoteIndex(type, ownerId, request, list, opening?.record),
    opening &&
      readDocument(opening, {
        request,
        isCurrent: () => reading && (!isCurrent || isCurrent()),
        onPreview: onNotePreview,
        previous: cachedDocument?.(opening.record, spaceRoute),
      }),
  ]).finally(() => {
    // Stop requesting further chunks if the parallel index read failed.
    reading = false;
  });
  const scoped = notes.items.filter((record) => {
    const scope = noteScopeOf(record);
    return (
      !record.archived_at &&
      !lockedNote(folders, record) &&
      scope?.type === type &&
      scope.ownerId === ownerId
    );
  });
  if (document) {
    // The selected note may be outside the bounded list. Never lose a direct
    // link because of pagination, or replace its revision with an older row.
    const index = scoped.findIndex((record) => record.id === document.id);
    if (index < 0) {
      if (!notes.partial) throw new LifeOSApiError('NOTE_UNAVAILABLE');
      scoped.unshift(document);
    } else if (scoped[index].revision <= document.revision) {
      scoped[index] = document;
    }
  }
  return {
    noteOwner,
    noteAreaId,
    noteSpaceRoute: spaceRoute,
    ...(folders.folder_locks && { folderLocks: folders.folder_locks }),
    records: {
      JournalEntry: scoped,
      NoteFolder: folders.items.filter((record) => {
        const scope = vaultScopeOf(record);
        return (
          record.kind === 'NoteFolder' &&
          !lockedNote(folders, record) &&
          !record.archived_at &&
          scope?.type === type &&
          scope.ownerId === ownerId
        );
      }),
    },
    partial: { JournalEntry: notes.partial, NoteFolder: folders.partial },
  };
}

/**
 * A route query has no React state, cache writes or navigation side effects.
 * Dependencies are injectable so tests can model slow and failing requests.
 */
export async function queryView(
  view,
  {
    expandedSubjects = () => [],
    request = api,
    list = readAll,
    isCurrent,
    onHeading,
    onNotePreview,
    cachedDocument,
  } = {},
) {
  const documentId = parseDocumentRoute(view);
  if (documentId || parseNotesRoute(view)) {
    const read = () =>
      queryNoteView(view, documentId, { request, list, isCurrent, onNotePreview, cachedDocument });
    try {
      return await read();
    } catch (error) {
      if (!documentId || error.code !== 'STALE_CURSOR' || (isCurrent && !isCurrent())) throw error;
      // A concurrent edit invalidated the web cursor. Drop its prefix and
      // reauthorize from byte zero once, including any new owner or locks.
      onNotePreview?.(null);
      return read();
    }
  }
  if (view === 'search') {
    const { records, failed, partial } = await loadSearchIndex(list, isCurrent);
    if (!Object.keys(records).length) throw new LifeOSApiError('SEARCH_UNAVAILABLE');
    const incomplete = new Set([...partial, ...failed]);
    return {
      records,
      partial: Object.fromEntries(
        [...Object.keys(records), ...failed].map((kind) => [kind, incomplete.has(kind)]),
      ),
    };
  }
  if (view === 'archive') return queryArchive(list);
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
    requireRouteRecord(record, view.slice(5), 'WorkspacePage', 'PAGE_UNAVAILABLE');
    const dashboard = await queryDashboard(record, { list, request });
    return { dashboard, records: {}, partial: {} };
  }
  if (view.startsWith('subject:')) {
    const id = view.slice(8);
    const { record } = await request('get', { id });
    const subject = requireRouteRecord(record, id, 'CollectionRecord', 'SUBJECT_UNAVAILABLE');
    const [{ record: parent }, { tasks, notes }] = await Promise.all([
      request('get', { id: subject.collection_id }),
      querySubject(id, list),
    ]);
    const collection = requireRouteRecord(
      parent,
      subject.collection_id,
      'Collection',
      'SUBJECT_UNAVAILABLE',
    );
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
    return {
      goal: requireRouteRecord(goal.record, view.slice(5), 'Goal', 'GOAL_UNAVAILABLE'),
      ...state,
    };
  }
  if (view.startsWith('project:')) {
    const id = view.slice(8);
    const [project, state] = await Promise.all([
      readHeading(request, id, 'Project', 'PROJECT_UNAVAILABLE', onHeading),
      queryKinds(['Task'], { project_id: id }, list),
    ]);
    return { project, ...state };
  }
  if (view.startsWith('area:')) {
    const listArea = listForRoute(view);
    if (listArea) return queryKinds(['Task'], { area_id: listArea.id }, list);
    return queryArea(view.slice(5), expandedSubjects, request, list, onHeading);
  }
  if (view.startsWith('collection:')) {
    const id = view.slice(11);
    const [collection, state] = await Promise.all([
      request('get', { id }),
      queryKinds(['CollectionRecord'], { collection_id: id }, list),
    ]);
    return {
      collection: requireRouteRecord(collection.record, id, 'Collection', 'COLLECTION_UNAVAILABLE'),
      ...state,
    };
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
  if (view === 'finance') return withBalance(queryKinds(financeKinds, {}, read), read);
  const state = await queryKinds(
    kindsByView[view] || [recordKindByView[view] || 'Task'],
    view === 'favorites' ? { favorites_only: true } : {},
    read,
  );
  if (view === 'home') {
    const choice = chooseHomePage(state.records.WorkspacePage, state.partial.WorkspacePage);
    return {
      ...state,
      homeChoice: choice,
      ...(choice.page
        ? { dashboard: await queryDashboard(choice.page, { list: read, request }) }
        : {}),
    };
  }
  return {
    ...state,
    ...(state.records.Collection && { collections: state.records.Collection }),
    ...(state.records.Area && { areas: state.records.Area }),
  };
}
