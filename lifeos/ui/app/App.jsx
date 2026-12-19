import { bindWorkspaceShortcuts } from './shortcuts.mjs';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useReminders } from '../features/reminders/useReminders.mjs';
import { useHabitLog } from '../pages/habits/useHabitLog.mjs';
import {
  FilterPreferences,
  useFilterPreferences,
} from '../features/task-filters/useFilterPreferences.mjs';
import { AppShell } from './layout/AppShell.jsx';
import { normalizeRoute, viewSupportsFilter } from './navigation.mjs';
import {
  documentRouteFor,
  isNotesRoute,
  notesExitRoute,
  notesRouteFor,
  parseNotesRoute,
  parseDocumentRoute,
} from '../features/notes/notes-routes.mjs';
import { createNoteDraftRegistry } from '../features/notes/note-draft-registry.mjs';
import { NoteDraftRecovery } from '../features/notes/NoteDraftRecovery.jsx';
import { createNoteCreation } from '../features/notes/note-create.mjs';
import { createFolderMutations } from '../features/notes/folder-mutations.mjs';
import { noteMutationPending } from '../features/notes/note-mutation-outcome.mjs';
import { FolderMutationNotice } from '../features/notes/FolderMutationNotice.jsx';
import { PendingNoteCreation } from '../features/notes/NewNoteForm.jsx';
import { WorkspaceRoutes } from './WorkspaceRoutes.jsx';
import { WorkspaceEditors } from './WorkspaceEditors.jsx';
import { useSpaceFavorite } from '../features/workspace-navigation/useSpaceFavorite.mjs';
import { useNavigationCatalog } from '../features/workspace-navigation/useNavigationCatalog.mjs';
import { CATALOG_KINDS } from '../features/workspace-navigation/catalog-loader.mjs';
import { previewWorkspace } from '../features/task-editor/model/task-write-preview.mjs';
import { useNarrowScreen } from '../shared/ui/useNarrowScreen.mjs';
import { useInlineTaskCreation } from '../features/task-editor/model/useInlineTaskCreation.mjs';
import { useNotice } from '../shared/ui/useNotice.mjs';
import { useWorkspaceData } from './model/useWorkspaceData.mjs';
import { overviewTasks } from '../overview.mjs';
import { localDate } from '../config.mjs';
import { useLocalDay } from '../shared/lib/local-clock.mjs';
import { matchesRecord } from '../entities/task/query.mjs';
import { workspaceHeading } from './model/workspace-heading.mjs';
import { useWeekNavigation } from '../pages/week/useWeekNavigation.mjs';
import {
  taskViewPreferences,
  updateTaskViewPreferences,
  taskStatusOptions,
} from '../features/task-sections/task-view-preferences.mjs';
import { latestTasksById } from '../entities/task/tree.mjs';
import { visibleWorkspace } from '../features/task-mutations/optimistic-exit.mjs';
import { useTaskMutations } from '../features/task-mutations/useTaskMutations.mjs';
import { useEditorProjects } from '../features/record-editor/useEditorProjects.mjs';
import { resolveEditorContext } from '../features/record-editor/record-context.mjs';
import { inheritedActiveSection } from '../features/task-editor/model/task-scope.mjs';
import { getSectionScope, changeTaskSection } from '../features/task-sections/section-actions.mjs';
import { useSectionLifecycle } from '../features/task-sections/useSectionLifecycle.mjs';
import { useSectionBatch } from '../features/task-sections/useSectionBatch.mjs';
import { SectionCreateForm } from '../features/task-sections/SectionCreateForm.jsx';
import { nextSectionPosition } from '../features/task-sections/section-order.mjs';
import {
  CompletionContext,
  ArchiveContext,
  InlineTaskContext,
  PendingContext,
  ActiveTaskWritesContext,
  SectionsContext,
} from '../entities/task/contexts.mjs';
import { isSubjectCollection } from '../pages/areas/area-model.mjs';
import { SUBJECT_FIELDS } from '../presets.mjs';
import { api } from '../shared/api/client.mjs';
import { readOnlyRecordKinds } from '../shared/config/record-kinds.mjs';

export function App() {
  const [query, setQuery] = useState('');
  const noteOrigin = useRef(null);
  // A display preference for the current app session; not a record mutation.
  const [inboxSort, setInboxSort] = useState('manual');
  const [projectPreferences, setProjectPreferences] = useState(() => new Map());
  const [editor, setEditor] = useState(null);
  const [sectionCreate, setSectionCreate] = useState(null);
  const [notice, setNotice] = useNotice();
  const [addMenu, setAddMenu] = useState(false);
  const palette = useRef(null);
  const today = useLocalDay();
  const workspace = useWorkspaceData({ onNotice: setNotice });
  const {
    active,
    navigate,
    sections,
    partial,
    sectionPartial,
    selectedArea,
    selectedProject,
    selectedGoal,
    selectedSubject,
    selectedCollection,
    setSelectedCollection,
    applyRecords: mergeRecords,
    invalidateViews,
    load,
  } = workspace;
  const reminderSettings = useReminders(active, workspace.syncedAt, workspace.reminderRevision);
  const tracker = useHabitLog(mergeRecords, load, setNotice);
  const [noteDrafts] = useState(() =>
    createNoteDraftRegistry({ onConfirmed: (record) => mergeRecords([record]) }),
  );
  useLayoutEffect(() => {
    void noteDrafts.recheckAccess(api, { initial: true });
    return () => noteDrafts.dispose();
  }, [noteDrafts]);
  const editedRecord = editor?.record;
  const checkNoteAccess = useCallback(() => {
    void noteDrafts.recheckAccess(api);
    if (!['JournalEntry', 'NoteFolder'].includes(editedRecord?.kind)) return;
    const token = Symbol();
    setEditor((current) =>
      current?.record === editedRecord ? { ...current, accessCheck: token } : current,
    );
    void api('get', { id: editedRecord.id })
      .then(({ record }) => {
        if (record?.id !== editedRecord.id || record.kind !== editedRecord.kind) return;
        setEditor((current) =>
          current?.accessCheck === token ? { ...current, accessCheck: null } : current,
        );
      })
      .catch(() => {}); // Keep the form suspended until access is confirmed.
  }, [editedRecord, noteDrafts]);
  const [{ noteCreation, folderMutations }] = useState(() => {
    const notes = createNoteCreation({
      onConfirmed: (record) => mergeRecords([record]),
      canStart: () => !noteMutationPending(folders.getSnapshot()),
    });
    const folders = createFolderMutations({
      onConfirmed: (record) => mergeRecords([record]),
      onGroupConfirmed: (records, scope) => {
        mergeRecords(records);
        if (!records[0]?.archived_at) return;
        const view = normalizeRoute(location.hash);
        const documentId = parseDocumentRoute(view);
        if (documentId && records.some((record) => record.id === documentId)) navigate(scope);
        else if (isNotesRoute(view)) void load({ background: true });
      },
      canStart: () => !noteMutationPending(notes.getSnapshot()),
    });
    return { noteCreation: notes, folderMutations: folders };
  });
  useEffect(() => {
    function changed(event) {
      if (event.key !== 'lifeos.folder-access') return;
      // The open palette holds a separate snapshot of titles and excerpts.
      palette.current?.close();
      noteCreation.invalidateAccess();
      folderMutations.invalidateAccess();
      checkNoteAccess();
      invalidateViews();
      void load({ discardSnapshot: true });
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [checkNoteAccess, folderMutations, invalidateViews, load, noteCreation]);
  const weekNavigation = useWeekNavigation(active === 'week');
  useEffect(() => {
    setQuery('');
    // Transient selectors belong to the old route. Keep an actual editor mounted:
    // it may contain an unsaved draft or the only receipt-retry key.
    setAddMenu(false);
    palette.current?.close();
  }, [active]);
  const projectId = active.startsWith('project:') ? active.slice(8) : null;
  const projectView = taskViewPreferences(projectPreferences, projectId);
  const projectReady =
    projectId &&
    workspace.loadedView === active &&
    !workspace.error &&
    selectedProject?.id === projectId;
  const changeProjectView = (patch) =>
    setProjectPreferences((previous) => updateTaskViewPreferences(previous, projectId, patch));
  const catalog = useNavigationCatalog(active, selectedProject, workspace.readCatalog);
  const filterPreferences = useFilterPreferences({
    onNavigate: () => {
      navigate('tasks');
      setQuery('');
    },
    onNotice: setNotice,
  });
  const applyRecords = (items) => mergeRecords(items);
  const favorite = useSpaceFavorite({
    workspace,
    catalog,
    onNotice: setNotice,
    onSaved: (record) => {
      mergeRecords([record]);
      void catalog.refresh();
      if (record.archived_at && normalizeRoute(location.hash) === 'project:' + record.id)
        select('projects');
      else void load({ background: true });
    },
  });
  const projects = useEditorProjects(editor);
  const taskRecords = useMemo(() => {
    const dashboardTasks = (workspace.dashboard?.blocks || []).flatMap(({ result }) =>
      result.items.filter((item) => item.kind === 'Task'),
    );
    return [...latestTasksById([...(workspace.records.Task || []), ...dashboardTasks]).values()];
  }, [workspace.records.Task, workspace.dashboard?.blocks]);
  const {
    complete,
    moveTaskDate,
    moves,
    retryMove,
    pendingTasks: mutationPending,
    activeTaskWrites: mutationWrites,
    completionPhases,
    retries,
    exits,
    archiveTask,
    reorderTasks,
    ordering,
    orderProjection,
    undo,
    undoCompletion,
    expireUndo,
  } = useTaskMutations({
    applyRecords,
    taskRecords,
    sections,
    sectionLookupComplete: !sectionPartial && workspace.loadedView === active,
    refresh: load,
    onNotice: setNotice,
  });
  const sectionLifecycle = useSectionLifecycle({
    refresh: load,
    invalidateViews,
    onNotice: setNotice,
  });
  const sectionBatch = useSectionBatch({ refresh: load, invalidateViews, onNotice: setNotice });
  const sectionScope = getSectionScope(active);
  const sectionMenuLabel =
    active === 'inbox'
      ? 'Inbox options'
      : active === 'tasks'
        ? 'Task options'
        : active.startsWith('project:')
          ? 'Project options'
          : active.startsWith('area:')
            ? 'Area options'
            : active.startsWith('subject:')
              ? 'Subject options'
              : null;
  const sectionCreateDisabled = Boolean(
    workspace.loading ||
      workspace.loadedView !== active ||
      workspace.error ||
      sectionPartial ||
      ordering ||
      sectionBatch.pending ||
      sectionLifecycle.pending.size ||
      editor ||
      addMenu ||
      sectionCreate,
  );
  const openSectionCreate = (invoker) => {
    if (!sectionMenuLabel || sectionCreateDisabled) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    const scoped = sections.filter(
      (section) =>
        section.data.scope_type === sectionScope.scope_type &&
        (section.data.scope_id || null) === (sectionScope.scope_id || null),
    );
    setSectionCreate({
      invoker,
      scope: sectionScope,
      position: nextSectionPosition(scoped),
    });
  };
  const narrow = useNarrowScreen();
  const inline = useInlineTaskCreation({
    active,
    tasks: workspace.records.Task,
    resolve: (defaults) =>
      resolveEditorContext({
        kind: 'Task',
        defaults,
        active,
        selectedArea,
        selectedProject,
        selectedGoal,
        selectedSubject,
        selectedCollection,
      }).defaults,
    applyRecords: mergeRecords,
    refresh: load,
    onNotice: setNotice,
  });

  const { pendingTasks, activeTaskWrites } = useMemo(() => {
    const ids = inline.previews.map((preview) => preview.id);
    const includePreviews = (writes) => (ids.length ? new Set([...writes, ...ids]) : writes);
    return {
      pendingTasks: includePreviews(mutationPending),
      activeTaskWrites: includePreviews(mutationWrites),
    };
  }, [inline.previews, mutationPending, mutationWrites]);
  const [initialFolderId, setInitialFolderId] = useState(null);
  const select = (view, folderId = null) => {
    setInitialFolderId(typeof folderId === 'string' ? folderId : null);
    if (isNotesRoute(view) && !isNotesRoute(active)) noteOrigin.current = { view, active };
    navigate(view);
    setQuery('');
  };
  const exitNotes = (scope, owner) => {
    const space = parseNotesRoute(scope);
    const origin = noteOrigin.current;
    const fallback = notesExitRoute(scope, owner);
    const destination =
      (space?.type === 'task' || scope === 'journal') && origin?.view === scope
        ? origin.active
        : fallback;
    select(destination);
    if (space?.type === 'task' && owner?.id === space.ownerId && !owner.archived_at)
      setEditor({ origin: destination, kind: 'Task', record: owner });
  };
  const open = (
    kind,
    record = null,
    collectionOverride = null,
    taskField = null,
    taskActions = null,
  ) => {
    if (editor) return;
    if (kind === 'JournalEntry') {
      const route = documentRouteFor(record);
      if (route) return select(route);
    }
    if (['calendar', 'tasks', 'pages', 'today', 'archive'].includes(kind)) return select(kind);
    if (kind === 'Task' && (record?.archived_at || pendingTasks.has(record?.id))) return;
    if (kind === 'Collection') return select('collection:' + record.id);
    if (kind === 'Area') return select('area:' + record.id);
    if (kind === 'Project') return select('project:' + record.id);
    if (kind === 'Goal') return select('goal:' + record.id);
    if (kind === 'WorkspacePage') return select('page:' + record.id);
    if (kind === 'CollectionRecord') {
      // Resolve the actual collection and its owning area's configuration.
      // An embedded page can link rows from outside the active area.
      void (async () => {
        try {
          const collection =
            collectionOverride?.id === record.collection_id
              ? collectionOverride
              : selectedCollection?.id === record.collection_id
                ? selectedCollection
                : (await api('get', { id: record.collection_id })).record;
          if (collection?.kind !== 'Collection' || collection.archived_at) throw Error();
          const parent = collection.area_id
            ? selectedArea?.id === collection.area_id && active === 'area:' + collection.area_id
              ? selectedArea
              : (await api('get', { id: collection.area_id })).record
            : null;
          if (location.hash !== '#' + active && !(active === 'home' && !location.hash)) return;
          const studySubject = isSubjectCollection(collection, parent);
          if (studySubject && active !== 'search' && !active.startsWith('collection:'))
            select('subject:' + record.id);
          else
            setEditor({ origin: active, kind, record, collection, isStudySubject: studySubject });
        } catch {
          setNotice('Could not load the record');
        }
      })();
      return;
    }
    setEditor({
      origin: active,
      kind,
      record,
      collection: selectedCollection,
      taskField,
      taskActions,
    });
  };

  const canCreateHere = () => {
    if (!active.includes(':') || (workspace.loadedView === active && !workspace.error)) return true;
    setNotice('Open an available workspace before adding a record.');
    return false;
  };

  const add = async (kind, defaults = {}) => {
    if (editor || !canCreateHere()) return;
    const { kind: inferred, defaults: context } = resolveEditorContext({
      kind,
      defaults,
      active: !kind || kind === 'JournalEntry' ? workspace.noteSpaceRoute || active : active,
      selectedArea,
      selectedProject,
      selectedGoal,
      selectedSubject,
      selectedCollection,
      selectedNoteOwner: workspace.selectedNoteOwner,
      noteAreaId: workspace.noteAreaId,
    });
    if (
      inferred === 'JournalEntry' &&
      (noteMutationPending(noteCreation.getSnapshot()) ||
        noteMutationPending(folderMutations.getSnapshot()))
    ) {
      setNotice('Resolve the pending note or folder change before creating another note.');
      return;
    }
    if (readOnlyRecordKinds.has(inferred)) {
      setNotice('This record type is managed by integrations.');
      return;
    }
    if (inferred === 'Task' && context.data?.parent_id) {
      context.data = {
        ...context.data,
        ...inheritedActiveSection(
          context.data,
          sections,
          !sectionPartial && workspace.loadedView === active,
        ),
      };
    }
    let collection =
      active.startsWith('collection:') || defaults.subjectCreation ? selectedCollection : null;
    if (
      inferred === 'CollectionRecord' &&
      context.collection_id &&
      collection?.id !== context.collection_id
    ) {
      try {
        collection = (await api('get', { id: context.collection_id })).record;
        if (location.hash !== '#' + active && !(active === 'home' && !location.hash)) return;
        if (collection.kind !== 'Collection' || collection.archived_at)
          throw Error('Collection unavailable');
      } catch (caught) {
        setNotice(caught.code || 'Could not load collection');
        return;
      }
    }
    if (
      inferred === 'CollectionRecord' &&
      !collection &&
      defaults.subjectCreation &&
      selectedArea &&
      workspace.areaMode === 'study' &&
      !workspace.areaIssue &&
      workspace.loadedView === active
    ) {
      try {
        const result = await api('create', {
          kind: 'Collection',
          title: 'Предметы',
          area_id: selectedArea.id,
          mutation_key: 'subjects_' + selectedArea.id,
          data: { fields: SUBJECT_FIELDS },
        });
        collection = result.record;
        invalidateViews();
        void catalog.refresh();
        if (!setSelectedCollection(collection, active)) {
          void load({ background: true });
          return;
        }
      } catch (caught) {
        setNotice(caught.code || 'Could not create subjects list');
        return;
      }
    }
    if (inferred === 'CollectionRecord' && !collection) {
      setNotice('Open a collection before adding a row');
      return;
    }
    setEditor({
      origin: active,
      kind: inferred,
      record: null,
      collection,
      defaults: context,
      isStudySubject: Boolean(defaults.subjectCreation),
    });
  };

  const changeSection = async (action, options) => {
    if (sectionBatch.pending) throw Error('Finish the pending section change first.');
    if (action === 'archive' || action === 'restore') {
      return sectionLifecycle.change(action, options);
    }
    try {
      if (action === 'move' || action === 'convert') {
        if (ordering || sectionLifecycle.pending.size || pendingTasks.size)
          throw Error('Finish pending task or section changes first.');
        return await sectionBatch.change(action, options, {
          sectionPartial,
          taskPartial: partial.Task,
        });
      }
      const changed = await changeTaskSection(action, options);
      if (changed === false) return;
      invalidateViews();
      await load({ background: true });
    } catch (error) {
      setNotice(error.code || error.message || 'Could not update section');
      void load({ background: true });
      throw error;
    }
  };
  const openSearch = () => {
    if (!editor && !addMenu) palette.current?.open();
  };
  const shortcutActions = useRef({});
  const supersededUndo = useRef(null);
  useLayoutEffect(() => {
    // After navigating or saving something else the named button is still
    // safe to use, but a generic Undo command would now be ambiguous.
    if (!undo || notice || shortcutActions.current.active !== active) supersededUndo.current = undo;
    const notes = isNotesRoute(active);
    shortcutActions.current = {
      active,
      search: openSearch,
      quickAdd: notes ? null : () => void add('Task'),
      undo:
        !notes && undo?.phase === 'available' && undo !== supersededUndo.current
          ? undoCompletion
          : null,
    };
  });
  useEffect(() => {
    if (editor || addMenu) return;
    return bindWorkspaceShortcuts(window, {
      get search() {
        return shortcutActions.current.search;
      },
      get quickAdd() {
        return shortcutActions.current.quickAdd;
      },
      get undo() {
        return shortcutActions.current.undo;
      },
    });
  }, [editor, addMenu]);

  const saved = (record, changedRecords) => {
    applyRecords(changedRecords || [record]);
    if (editor?.defaults?.inlineScope) inline.clear(editor.defaults.inlineScope);
    setEditor(null);
    setNotice('Changes saved', 2200);
    const currentRoute = normalizeRoute(location.hash);
    // The receipt belongs to the editor origin, not whichever route the user
    // navigated to while the request was in flight.
    if (editor?.origin === currentRoute) {
      if (record?.archived_at && currentRoute.endsWith(':' + record.id)) {
        select('archive');
      } else if (!editor?.record && documentRouteFor(record)) {
        select(documentRouteFor(record));
      } else if (record?.kind === 'WorkspacePage') {
        if (record.archived_at && currentRoute !== 'archive') select('pages');
        else if (!editor?.record && !record.archived_at) select('page:' + record.id);
      }
    }
    if (CATALOG_KINDS.includes(record?.kind)) void catalog.refresh();
    void load({ background: true });
  };
  const openActivityRecord = async (kind, { id }, current) => {
    try {
      // The document route loads its own window. Check access and archive state
      // without downloading the entire Markdown before opening that route.
      if (kind === 'JournalEntry') {
        const note = await api('note_stat', { id });
        if (!current()) return;
        if (!note.archived_at) return open(kind, note);
      }
      const { record } = await api('get', { id });
      if (!current()) return;
      if (record.archived_at && ['Task', 'Section'].includes(kind)) {
        select('archive');
        setQuery(record.title);
      } else if (record.archived_at && !editor) {
        setEditor({ origin: active, kind, record });
      } else open(kind, record);
    } catch (error) {
      if (current()) setNotice(error.code || 'Could not load record');
    }
  };
  const actions = {
    reminderSettings,
    tracker,
    noteDrafts,
    noteCreation,
    folderMutations,
    privacyChanged: (scope, background = false) => {
      checkNoteAccess();
      invalidateViews();
      try {
        localStorage.setItem('lifeos.folder-access', crypto.randomUUID());
      } catch {
        // Per-tab access is still enforced by the server without storage.
      }
      if (scope) select(scope);
      else void load({ background, discardSnapshot: !background });
    },
    navigate: select,
    initialFolderId,
    exitNotes,
    search: openSearch,
    open,
    add,
    complete,
    archiveTask,
    moveTaskDate,
    moves,
    retryMove,
    openActivityRecord,
    refresh: load,
    edit: (record) => {
      if (record.kind === 'JournalEntry' && noteDrafts.isDirty(record.id)) {
        setNotice('Resolve the unsaved note draft before editing its properties.');
        return;
      }
      if (!editor) setEditor({ origin: active, kind: record.kind, record });
    },
    editSubject: (record) => {
      if (editor) return;
      setEditor({
        origin: active,
        kind: 'CollectionRecord',
        record,
        collection: selectedCollection,
        isStudySubject: true,
      });
    },
  };

  const view = visibleWorkspace(previewWorkspace(workspace, inline.previews), exits);
  const heading = workspaceHeading(workspace, catalog);
  let todayTasks;
  if (active === 'today' && view.loadedView === active && !view.error) {
    todayTasks = {
      today,
      ...overviewTasks(
        (view.records.Task || []).filter((record) => matchesRecord(record, query)),
        today,
        localDate,
      ),
    };
    const count = todayTasks.overdue.length + todayTasks.due.length;
    if (count)
      heading.subtitle =
        count + (count === 1 ? ' task' : ' tasks') + (view.partial.Task ? ' loaded' : '');
  }
  return (
    <ActiveTaskWritesContext.Provider value={activeTaskWrites}>
      <PendingContext.Provider value={pendingTasks}>
        <CompletionContext.Provider value={completionPhases}>
          <ArchiveContext.Provider value={archiveTask}>
            <SectionsContext.Provider
              value={{
                sections,
                scope: sectionScope,
                change: changeSection,
                lifecyclePending: sectionLifecycle.pending,
                batchPending: sectionBatch.pending,
                reorder: reorderTasks,
                ordering,
                partial: sectionPartial || partial.Task,
                orderProjection,
              }}
            >
              <FilterPreferences.Provider value={filterPreferences}>
                <InlineTaskContext.Provider
                  value={{
                    ...inline,
                    openEdit: narrow ? undefined : inline.openEdit,
                    openField: (record, field) => open('Task', record, null, field),
                    taskRecords: workspace.records.Task || [],
                    projects: catalog.records.Project || [],
                    sections,
                    catalog: catalog.records,
                  }}
                >
                  <AppShell
                    active={active}
                    contentReady={workspace.loadedView === active && !workspace.loading}
                    heading={heading}
                    weekNavigation={weekNavigation}
                    favorite={favorite}
                    onOpenNotes={(() => {
                      const owner = active.startsWith('project:')
                        ? selectedProject
                        : active.startsWith('area:')
                          ? selectedArea
                          : active.startsWith('subject:')
                            ? selectedSubject
                            : null;
                      const route = notesRouteFor(owner);
                      return route ? () => select(route) : undefined;
                    })()}
                    onNavigate={select}
                    onSearch={openSearch}
                    search={{
                      ref: palette,
                      loadedRecords:
                        workspace.loadedView === active && !workspace.error
                          ? workspace.records
                          : {},
                      viewFilter: viewSupportsFilter(active) ? query : null,
                      onOpen: open,
                      onAdd: add,
                    }}
                    catalog={catalog}
                    onAdd={(event) => {
                      if (!editor && canCreateHere()) {
                        setAddMenu({
                          pointer: event?.detail
                            ? { x: event.clientX, y: event.clientY, at: performance.now() }
                            : null,
                        });
                      }
                    }}
                    onDrafts={() => {
                      if (!editor && !addMenu) setAddMenu({ drafts: true });
                    }}
                    query={query}
                    onQueryChange={setQuery}
                    inboxSort={inboxSort}
                    onInboxSortChange={setInboxSort}
                    inboxSortDisabled={Boolean(ordering || sectionBatch.pending)}
                    sectionMenu={
                      sectionMenuLabel
                        ? {
                            label: sectionMenuLabel,
                            onEditArea:
                              selectedArea && active === 'area:' + selectedArea.id
                                ? () => actions.edit(selectedArea)
                                : undefined,
                            onAddSection: openSectionCreate,
                            sectionDisabled: sectionCreateDisabled,
                          }
                        : null
                    }
                    projectMenu={
                      projectId
                        ? {
                            ...projectView,
                            statusOptions: taskStatusOptions(
                              projectReady ? workspace.records.Task || [] : [],
                              projectView.status,
                            ),
                            sortDisabled:
                              !projectReady || Boolean(ordering || sectionBatch.pending),
                            editDisabled: !projectReady,
                            onSortChange: (sort) => changeProjectView({ sort }),
                            onStatusChange: (status) => changeProjectView({ status }),
                            onEdit: () => projectReady && actions.edit(selectedProject),
                            onAddSubproject: () =>
                              projectReady && void add('Project', { project_id: projectId }),
                          }
                        : null
                    }
                    notice={notice}
                    refreshFailed={workspace.refreshFailed}
                    retries={
                      new Map([...retries, ...sectionLifecycle.retries, ...sectionBatch.retries])
                    }
                    undo={undo}
                    onUndo={undoCompletion}
                    onExpireUndo={expireUndo}
                    retryInline={inline.pending?.phase === 'unknown' ? inline.retry : null}
                    onRefresh={() => {
                      void catalog.refresh();
                      void load({ background: true });
                    }}
                    refreshing={workspace.refreshing || workspace.loading}
                    syncedAt={workspace.syncedAt}
                    sectionPartial={sectionPartial}
                    overlays={
                      <>
                        {sectionCreate && (
                          <SectionCreateForm
                            request={sectionCreate}
                            change={changeSection}
                            onClose={() => setSectionCreate(null)}
                          />
                        )}
                        <WorkspaceEditors
                          onCheckAccess={checkNoteAccess}
                          editor={editor}
                          workspace={workspace}
                          projects={projects}
                          catalog={catalog.records}
                          onClose={() => setEditor(null)}
                          onSaved={saved}
                          onPatched={(record, changedRecords) => {
                            applyRecords(changedRecords || [record]);
                            void load({ background: true });
                          }}
                          onComplete={complete}
                          onNavigate={select}
                          retries={retries}
                          onRefresh={() => {
                            void catalog.refresh();
                            void load({ background: true });
                          }}
                          addMenu={addMenu}
                          onCloseAdd={() => setAddMenu(false)}
                          onResume={(draft) => {
                            setAddMenu(false);
                            setEditor({
                              origin: active,
                              kind: 'Task',
                              record: null,
                              defaults: { ...draft.defaults, draftId: draft.id },
                            });
                          }}
                          onAdd={add}
                        />
                      </>
                    }
                  >
                    <NoteDraftRecovery registry={noteDrafts} onCheckAccess={checkNoteAccess} />
                    <FolderMutationNotice
                      mutations={folderMutations}
                      onRefresh={() => void load({ background: true })}
                      inNotes={isNotesRoute(active)}
                    />
                    <PendingNoteCreation
                      inNotes={isNotesRoute(active)}
                      creation={noteCreation}
                      active={
                        workspace.loadedView === active && !workspace.error
                          ? workspace.noteSpaceRoute || active
                          : null
                      }
                    />
                    <WorkspaceRoutes
                      workspace={view}
                      todayTasks={todayTasks}
                      catalog={catalog}
                      actions={actions}
                      query={query}
                      pendingTasks={pendingTasks}
                      inboxSort={inboxSort}
                      projectView={projectView}
                      weekNavigation={weekNavigation}
                    />
                  </AppShell>
                </InlineTaskContext.Provider>
              </FilterPreferences.Provider>
            </SectionsContext.Provider>
          </ArchiveContext.Provider>
        </CompletionContext.Provider>
      </PendingContext.Provider>
    </ActiveTaskWritesContext.Provider>
  );
}
