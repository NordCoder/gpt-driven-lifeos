import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/client.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { normalizeRoute } from '../navigation.mjs';
import { querySubject, queryView } from './view-queries.mjs';
import { mergeDashboard } from '../../features/dynamic-workspace/query-dashboard.mjs';
import { mergeConfirmedRecords, mergeSelectedRecords } from './record-cache.mjs';

const EMPTY_VIEW = { records: {}, partial: {} };

export function useWorkspaceData({ onNotice }) {
  const [active, setActive] = useState(() => normalizeRoute(location.hash));
  const [schema, setSchema] = useState(null);
  const [state, setState] = useState(EMPTY_VIEW);
  const [areas, setAreas] = useState([]);
  const [collections, setCollections] = useState([]);
  const [sections, setSections] = useState([]);
  const [sectionPartial, setSectionPartial] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadedView, setLoadedView] = useState(null);
  const [error, setError] = useState('');
  const [subjectLoading, setSubjectLoading] = useState(() => new Set());
  const [activityBusy, setActivityBusy] = useState(false);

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
      setRefreshing(false);
      requestId.current++;
      expandedSubjects.current.clear();
      subjectRequests.current.clear();
      setSubjectLoading(new Set());
      activityRequest.current++;
      activityPending.current = false;
      setActivityBusy(false);

      const snapshot = cache.current.get(view);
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
    [installView],
  );

  const load = useCallback(
    async ({ background = false } = {}) => {
      const view = activeRef.current;
      const request = ++requestId.current;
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
        const [snapshot, currentSchema, sectionsResult] = await Promise.all([
          queryView(view, { expandedSubjects: () => expandedSubjects.current }),
          schemaRef.current ? Promise.resolve(schemaRef.current) : api('schema', {}),
          readAll({ kind: 'Section' }),
        ]);
        if (!valid()) return;
        schemaRef.current = currentSchema;
        setSchema(currentSchema);
        setSections(sectionsResult.items);
        setSectionPartial(sectionsResult.partial);
        const confirmed = { ...snapshot, syncedAt: Date.now() };
        cache.current.set(view, confirmed);
        installView(view, confirmed);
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
          ].includes(caught.code);
        if (retainSnapshot && !unavailable) {
          onNotice('Could not refresh. Your last confirmed changes are shown.');
        } else {
          if (unavailable) {
            cache.current.delete(view);
            setState(EMPTY_VIEW);
          }
          loadedViewRef.current = view;
          setLoadedView(view);
          setError(caught.code || caught.message || 'Could not load workspace');
        }
      } finally {
        if (valid()) setLoading(false);
        // A subject expansion may invalidate the snapshot without starting another refresh.
        if (request === requestId.current && view === activeRef.current) setRefreshing(false);
      }
    },
    [installView, onNotice],
  );

  useEffect(() => {
    const onHash = () => {
      if (location.hash === '#page') return;
      const view = normalizeRoute(location.hash);
      if (location.hash && location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
      switchView(view);
    };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, [switchView]);

  const invalidateLoad = useCallback(() => {
    requestId.current++;
  }, []);

  useEffect(() => {
    void load({ background: cache.current.has(active) });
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

  const toggleSubject = useCallback(
    async (subject, open) => {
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
              ...(previous.records.JournalEntry || []).filter(
                (item) => item.data?.subject_id !== id,
              ),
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
    },
    [],
  );

  const invalidateViews = useCallback(() => {
    cache.current.clear();
    recordsVersion.current++;
    subjectMutationVersion.current++;
  }, []);

  const applyRecords = useCallback(
    (items, expectedView = activeRef.current) => {
      invalidateViews();
      const view = activeRef.current;
      if (expectedView !== view || loadedViewRef.current !== view) return;
      setState((previous) => ({
        ...previous,
        ...mergeSelectedRecords(previous, items),
        records: mergeConfirmedRecords(previous.records, items, view),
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

  return {
    active,
    navigate,
    schema,
    records: state.records,
    dashboard: state.dashboard,
    homeChoice: state.homeChoice,
    partial: state.partial,
    archiveErrors: state.archiveErrors || {},
    subjectErrors: state.subjectErrors || {},
    areas,
    collections,
    sections,
    sectionPartial,
    loadedView,
    loading,
    refreshing,
    syncedAt: loadedView === active ? state.syncedAt : null,
    error,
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
