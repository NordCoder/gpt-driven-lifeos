import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/client.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { isNotesRoute, parseDocumentRoute } from '../../features/notes/notes-routes.mjs';
import { normalizeRoute } from '../navigation.mjs';
import { querySubject, queryView } from './view-queries.mjs';
import { mergeDashboard } from '../../features/dynamic-workspace/query-dashboard.mjs';
import {
  forgetView,
  mergeConfirmedRecords,
  mergeSelectedRecords,
  rememberView,
} from './record-cache.mjs';
import { createWorkspacePrefetch } from './workspace-prefetch.mjs';

const EMPTY_VIEW = { records: {}, partial: {} };

export function useWorkspaceData({ onNotice }) {
  const [active, setActive] = useState(() => normalizeRoute(location.hash));
  const [schema, setSchema] = useState(null);
  const [reminderRevision, setReminderRevision] = useState(0);
  const [state, setState] = useState(EMPTY_VIEW);
  const [areas, setAreas] = useState([]);
  const [collections, setCollections] = useState([]);
  const [sections, setSections] = useState([]);
  const [sectionPartial, setSectionPartial] = useState(false);
  const [notePreview, setNotePreview] = useState(null);
  const [headingRecord, setHeadingRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadedView, setLoadedView] = useState(null);
  const [error, setError] = useState('');
  const [subjectLoading, setSubjectLoading] = useState(() => new Set());
  const [activityBusy, setActivityBusy] = useState(false);
  const [prefetch] = useState(() => createWorkspacePrefetch({ list: readAll }));

  const activeRef = useRef(active);
  const schemaRef = useRef(null);
  const loadedViewRef = useRef(null);
  const cache = useRef(new Map());
  const requestId = useRef(0);
  const recordsVersion = useRef(0);
  const subjectMutationVersion = useRef(0);
  const expandedSubjects = useRef(new Set());
  const subjectRequests = useRef(new Map());
  const activityRequest = useRef(0);
  const activityPending = useRef(false);

  const installView = useCallback((view, snapshot) => {
    setState(snapshot);
    if (snapshot.areas) setAreas(snapshot.areas);
    if (snapshot.collections) setCollections(snapshot.collections);
    loadedViewRef.current = view;
    setLoadedView(view);
    setError('');
  }, []);

  const switchView = useCallback(
    (view) => {
      if (view === activeRef.current) return;
      activeRef.current = view;
      setNotePreview(null);
      setHeadingRecord(null);
      setRefreshing(false);
      requestId.current++;
      expandedSubjects.current.clear();
      subjectRequests.current.clear();
      setSubjectLoading(new Set());
      activityRequest.current++;
      activityPending.current = false;
      setActivityBusy(false);

      const snapshot = (schemaRef.current && prefetch.snapshot(view)) || cache.current.get(view);
      if (snapshot) {
        installView(view, snapshot);
        setLoading(false);
      } else {
        loadedViewRef.current = null;
        setLoadedView(null);
        setLoading(true);
        setError('');
      }
      setActive(view);
    },
    [installView, prefetch],
  );

  const load = useCallback(
    async ({ background = false, discardSnapshot = false } = {}) => {
      const view = activeRef.current;
      // A permissions change invalidates even the offline fallback. Forget
      // the old snapshot before a second focus refresh can reuse it.
      if (discardSnapshot) {
        loadedViewRef.current = null;
        setLoadedView(null);
        setState(EMPTY_VIEW);
        setHeadingRecord(null);
      }
      const request = ++requestId.current;
      setNotePreview(null);
      const version = recordsVersion.current;
      const valid = () =>
        request === requestId.current &&
        version === recordsVersion.current &&
        view === activeRef.current;
      // A background refresh is only meaningful with a visible confirmed snapshot.
      const retainSnapshot = background && loadedViewRef.current === view;
      setRefreshing(retainSnapshot);
      if (!retainSnapshot) {
        setLoading(true);
        setError('');
      }
      try {
        let metadataReady = false;
        const publishAvailable = () => {
          if (!valid() || !metadataReady) return;
          const available = prefetch.snapshot(view);
          if (!available) return;
          installView(view, available);
          setLoading(false);
          setRefreshing(true);
        };
        const route = queryView(view, {
          isCurrent: valid,
          cachedDocument: discardSnapshot
            ? undefined
            : (record, scope) => {
                const prior = cache.current.get(scope);
                return prior?.records.JournalEntry?.find((note) => note.id === record.id);
              },
          onNotePreview: (record, text) => {
            if (valid() && !retainSnapshot) setNotePreview(record ? { record, text } : null);
          },
          onHeading: (record) => {
            if (valid() && !retainSnapshot) setHeadingRecord(record);
          },
          expandedSubjects: () => expandedSubjects.current,
          list: async (source) => {
            const result = await prefetch.read(source);
            publishAvailable();
            return result;
          },
        });
        const metadata = Promise.all([
          schemaRef.current ? Promise.resolve(schemaRef.current) : api('schema', {}),
          // A note selection or index refresh does not edit task sections.
          // Reuse confirmed metadata until we leave Notes.
          schemaRef.current && isNotesRoute(view) ? null : readAll({ kind: 'Section' }),
        ]).then(([currentSchema, sectionsResult]) => {
          if (!valid()) return;
          schemaRef.current = currentSchema;
          setSchema(currentSchema);
          if (sectionsResult) {
            setSections(sectionsResult.items);
            setSectionPartial(sectionsResult.partial);
          }
          metadataReady = true;
          publishAvailable();
        });
        const [snapshot] = await Promise.all([route, metadata]);
        if (!valid()) return;
        const available = prefetch.snapshot(view);
        const confirmed =
          available && !available.pendingKinds.length
            ? available
            : { ...snapshot, syncedAt: Date.now() };
        rememberView(cache.current, view, confirmed);
        installView(view, confirmed);
        // Warm only missing shared sources after the foreground view is usable.
        // No per-area/project fan-out and no background retry loop.
        void prefetch.warm();
      } catch (caught) {
        if (!valid()) return;
        const unavailable =
          view.includes(':') &&
          [
            'NOT_FOUND',
            'INVALID_REFERENCE',
            'AREA_UNAVAILABLE',
            'PAGE_UNAVAILABLE',
            'PROJECT_UNAVAILABLE',
            'GOAL_UNAVAILABLE',
            'SUBJECT_UNAVAILABLE',
            'COLLECTION_UNAVAILABLE',
            'NOTE_UNAVAILABLE',
            'NOTE_SPACE_UNAVAILABLE',
          ].includes(caught.code);
        if ((retainSnapshot || loadedViewRef.current === view) && !unavailable) {
          // Only the retained view is stale. An installed snapshot replaces this
          // warning without clearing a later mutation message or an undo action.
          setState((previous) => ({ ...previous, refreshFailed: true }));
        } else {
          if (unavailable) {
            forgetView(cache.current, view);
            setState(EMPTY_VIEW);
          }
          loadedViewRef.current = view;
          setLoadedView(view);
          setError(caught.code || caught.message || 'Could not load workspace');
        }
      } finally {
        if (valid()) {
          setLoading(false);
          setNotePreview(null);
        }
        // A subject expansion may invalidate the snapshot without starting another refresh.
        if (request === requestId.current && view === activeRef.current) setRefreshing(false);
      }
    },
    [installView, prefetch],
  );

  useEffect(() => {
    const onHash = () => {
      if (location.hash === '#page') return;
      const view = normalizeRoute(location.hash);
      if (location.hash && location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
      switchView(view);
    };
    addEventListener('hashchange', onHash);
    // The browser may have changed the hash after the initial render but
    // before this effect subscribed. Reconcile the current URL immediately.
    onHash();
    return () => removeEventListener('hashchange', onHash);
  }, [switchView]);

  const invalidateLoad = useCallback(() => {
    requestId.current++;
  }, []);

  useEffect(() => {
    // A hash reconciliation can advance activeRef before this render's
    // effect runs. Only the committed route should start a foreground load.
    if (activeRef.current !== active) return;
    void load({ background: loadedViewRef.current === active });
    return invalidateLoad;
  }, [active, load, invalidateLoad]);

  useEffect(() => {
    const onFocus = () => void load({ background: true });
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const navigate = useCallback(
    (view) => {
      const route = normalizeRoute(view);
      switchView(route);
      if (location.hash !== '#' + route) history.pushState(null, '', '#' + route);
    },
    [switchView],
  );

  const toggleSubject = useCallback(async (subject, open) => {
    const id = subject.id;
    // Use unique tokens rather than per-subject counters that can be reset on navigation.
    const token = Symbol(id);
    subjectRequests.current.set(id, token);
    if (!open) {
      expandedSubjects.current.delete(id);
      setSubjectLoading((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      return;
    }

    expandedSubjects.current.add(id);
    recordsVersion.current++;
    setSubjectLoading((previous) => new Set(previous).add(id));
    const view = activeRef.current;
    const version = subjectMutationVersion.current;
    const current = () => activeRef.current === view && subjectRequests.current.get(id) === token;
    const valid = () =>
      current() && version === subjectMutationVersion.current && expandedSubjects.current.has(id);

    try {
      const { tasks, notes } = await querySubject(id);
      if (!valid()) return;
      setState((previous) => ({
        ...previous,
        subjectErrors: Object.fromEntries(
          Object.entries(previous.subjectErrors || {}).filter(([key]) => key !== id),
        ),
        records: {
          ...previous.records,
          Task: [
            ...(previous.records.Task || []).filter((item) => item.data?.subject_id !== id),
            ...tasks.items,
          ],
          JournalEntry: [
            ...(previous.records.JournalEntry || []).filter((item) => item.data?.subject_id !== id),
            ...notes.items,
          ],
        },
        partial: {
          ...previous.partial,
          Task: previous.partial.Task || tasks.partial,
          JournalEntry: previous.partial.JournalEntry || notes.partial,
        },
      }));
    } catch (caught) {
      if (valid()) {
        setState((previous) => ({
          ...previous,
          subjectErrors: {
            ...previous.subjectErrors,
            [id]: caught.code || 'Could not load subject',
          },
        }));
      }
    } finally {
      if (current()) {
        setSubjectLoading((previous) => {
          const next = new Set(previous);
          next.delete(id);
          return next;
        });
      }
    }
  }, []);

  const invalidateViews = useCallback(
    (confirmedItems) => {
      cache.current.clear();
      prefetch.invalidate(confirmedItems);
      if (
        !confirmedItems ||
        confirmedItems.some((item) => item?.kind === 'Task' || item?.kind === 'Routine')
      )
        setReminderRevision((previous) => previous + 1);
      recordsVersion.current++;
      subjectMutationVersion.current++;

      // A late save can invalidate the next page before its first read settles.
      // Let an explicit refresh or another navigation take precedence.
      if (loadedViewRef.current === null) {
        const interrupted = requestId.current;
        queueMicrotask(() => {
          if (requestId.current === interrupted) void load();
        });
      }
    },
    [load, prefetch],
  );

  const applyRecords = useCallback(
    (items, expectedView = activeRef.current) => {
      invalidateViews(items);
      const view = activeRef.current;
      if (expectedView !== view || loadedViewRef.current !== view) return;
      setState((previous) => ({
        ...previous,
        ...mergeSelectedRecords(previous, items),
        records: mergeConfirmedRecords(previous.records, items, view, previous.noteSpaceRoute),
        dashboard: mergeDashboard(previous.dashboard, items),
      }));
    },
    [invalidateViews],
  );

  const setSelectedCollection = useCallback((collection, expectedView) => {
    if (expectedView !== activeRef.current) return false;
    setState((previous) => ({ ...previous, collection }));
    return true;
  }, []);

  const moreActivity = useCallback(async () => {
    const cursor = state.activity?.cursor;
    if (!cursor || activityPending.current || activeRef.current !== 'activity') return;
    const token = ++activityRequest.current;
    const version = recordsVersion.current;
    const valid = () =>
      activityRequest.current === token &&
      activeRef.current === 'activity' &&
      recordsVersion.current === version;
    activityPending.current = true;
    setActivityBusy(true);
    try {
      const result = await api('activity', { limit: 30, cursor });
      if (!valid()) return;
      setState((previous) => {
        if (previous.activity?.cursor !== cursor) return previous;
        return {
          ...previous,
          activity: {
            items: [...previous.activity.items, ...result.items],
            cursor: result.next_cursor,
          },
        };
      });
    } catch (caught) {
      if (valid()) onNotice(caught.code || 'Could not load activity');
    } finally {
      if (activityRequest.current === token) {
        activityPending.current = false;
        setActivityBusy(false);
      }
    }
  }, [state.activity, onNotice]);

  const confirmedView = loadedView === active && !error;
  const openingNote = parseDocumentRoute(active);
  const keepExplorer =
    loading &&
    !error &&
    state.noteSpaceRoute &&
    (active === state.noteSpaceRoute ||
      (openingNote && state.records.JournalEntry?.some((note) => note.id === openingNote)));
  const showNotes = confirmedView || keepExplorer;

  return {
    active,
    navigate,
    schema,
    records: state.records,
    dashboard: state.dashboard,
    homeChoice: state.homeChoice,
    historyCursors: state.historyCursors,
    partial: state.partial,
    pendingKinds: state.pendingKinds || [],
    readCatalog: prefetch.readCatalog,
    archiveErrors: state.archiveErrors || {},
    subjectErrors: state.subjectErrors || {},
    areas,
    collections,
    sections,
    sectionPartial,
    loadedView,
    loading,
    refreshing,
    refreshFailed: confirmedView && Boolean(state.refreshFailed),
    reminderRevision,
    syncedAt: loadedView === active ? state.syncedAt : null,
    error,
    folderLocks: showNotes ? state.folderLocks : undefined,
    selectedNoteOwner: showNotes ? state.noteOwner || null : null,
    noteAreaId: showNotes ? state.noteAreaId || null : null,
    noteSpaceRoute: showNotes ? state.noteSpaceRoute || null : null,
    notePreview:
      loading && !error && openingNote && notePreview?.record.id === openingNote
        ? notePreview
        : null,
    headingRecord: !confirmedView && loading && !error ? headingRecord : null,
    selectedArea: confirmedView ? state.area || null : null,
    areaMode: state.areaMode || null,
    areaIssue: state.areaIssue || '',
    areaDashboardError: state.areaDashboardError || '',
    selectedProject: confirmedView ? state.project || null : null,
    selectedGoal: confirmedView ? state.goal || null : null,
    selectedSubject: confirmedView ? state.subject || null : null,
    selectedCollection: confirmedView ? state.collection || null : null,
    setSelectedCollection,
    subjectLoading,
    toggleSubject,
    activityItems: state.activity?.items || [],
    activityCursor: state.activity?.cursor || null,
    activityBusy,
    moreActivity,
    applyRecords,
    invalidateViews,
    load,
  };
}
