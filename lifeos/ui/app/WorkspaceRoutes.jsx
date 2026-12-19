import React from 'react';
import { NotesFeedback, NotesWorkspace } from '../features/notes/NotesWorkspace.jsx';
import { isNotesRoute, parseDocumentRoute } from '../features/notes/notes-routes.mjs';
import { HabitsPage } from '../pages/habits/HabitsPage.jsx';
import { DashboardPage } from '../features/dynamic-workspace/DashboardPage.jsx';
import { PagesIndex } from '../features/dynamic-workspace/PagesIndex.jsx';
import { SearchPage } from '../features/workspace-search/SearchPage.jsx';
import { FiltersPage } from '../features/task-filters/FiltersPage.jsx';
import { GoalPage } from '../pages/goals/GoalPage.jsx';
import { FinancePage } from '../pages/finance/FinancePage.jsx';
import { TodayPage } from '../pages/today/TodayPage.jsx';
import { OverviewPage } from '../pages/overview/OverviewPage.jsx';
import { BrowsePage } from '../pages/browse/BrowsePage.jsx';
import { CalendarPage } from '../pages/calendar/CalendarPage.jsx';
import { AreasPage } from '../pages/areas/AreasPage.jsx';
import { AreaPage } from '../pages/areas/AreaPage.jsx';
import { SubjectPage } from '../pages/study/SubjectPage.jsx';
import { ProjectPage } from '../pages/projects/ProjectPage.jsx';
import { CollectionsPage } from '../pages/collections/CollectionsPage.jsx';
import { CollectionPage } from '../pages/collections/CollectionPage.jsx';
import { InboxPage } from '../pages/inbox/InboxPage.jsx';
import { ArchivePage } from '../pages/archive/ArchivePage.jsx';
import { CompletedPage } from '../pages/completed/CompletedPage.jsx';
import { ActivityPage } from '../pages/activity/ActivityPage.jsx';
import WeekView from '../pages/week/WeekPage.jsx';
import { DataView } from '../widgets/record-views/DataView.jsx';
import { MultiKindView } from '../widgets/record-views/MultiKindView.jsx';
import { readOnlyRecordKinds, recordKindByView } from '../shared/config/record-kinds.mjs';
import { isOpenTask } from '../entities/task/status.mjs';
import { matchesRecord } from '../entities/task/query.mjs';
import { pageCreation } from '../features/record-editor/record-context.mjs';
import { PageAdd } from '../shared/ui/PageAdd.jsx';
import { ReminderSettings } from '../features/reminders/ReminderSettings.jsx';
import { listForRoute, reminders } from '../../domain/task-lists.mjs';
import { TaskListView } from '../widgets/record-views/TaskListView.jsx';
import { ErrorState, LoadingState } from '../shared/ui/FeedbackState.jsx';

export function WorkspaceRoutes(props) {
  const { active, partial, loading, loadedView, error } = props.workspace;
  if (active === 'browse' || active === 'favorites') {
    return (
      <BrowsePage
        key={active}
        favoritesOnly={active === 'favorites'}
        notes={loadedView === active ? props.workspace.records : {}}
        notesPending={loading || loadedView !== active}
        notesFailed={error}
        onRetry={() => props.workspace.load({ background: true })}
        notesPartial={partial.NoteFolder || partial.JournalEntry}
        catalog={props.catalog}
        onNavigate={props.actions.navigate}
        onSearch={props.actions.search}
        onAdd={props.actions.add}
      />
    );
  }
  const creation =
    !loading &&
    loadedView === active &&
    !error &&
    pageCreation(props.workspace, props.weekNavigation);
  const reportsPartial =
    [
      'home',
      'today',
      'week',
      'calendar',
      'tasks',
      'search',
      'inbox',
      'completed',
      'archive',
      'pages',
    ].includes(active) ||
    active.startsWith('goal:') ||
    active.startsWith('page:');
  const incomplete = Object.entries(partial || {})
    .filter(([, value]) => value)
    .map(([kind]) => kind);
  return (
    <>
      {!reportsPartial && !loading && loadedView === active && !error && incomplete.length > 0 && (
        <p className="warning" role="status">
          Partial data: first 250 records per source ({incomplete.join(', ')}). Counts and totals
          may be incomplete.
        </p>
      )}
      <WorkspaceContent {...props} />
      {/* Finance owns plan creation and manual transactions in History. */}
      {creation && creation[0] !== 'Expense' && (
        <PageAdd label={creation[1]} onClick={() => props.actions.add(creation[0], creation[2])} />
      )}
    </>
  );
}

function WorkspaceContent({
  workspace,
  catalog,
  actions,
  query,
  pendingTasks,
  todayTasks,
  inboxSort,
  projectView,
  weekNavigation,
}) {
  const {
    active,
    dashboard,
    homeChoice,
    records,
    partial,
    areas,
    collections,
    selectedArea,
    selectedProject,
    selectedGoal,
    selectedSubject,
    selectedCollection,
    subjectLoading,
    loading,
    loadedView,
    error,
    activityItems,
    activityCursor,
    activityBusy,
    moreActivity,
    toggleSubject,
  } = workspace;
  const { open, add, complete, moveTaskDate, editSubject, openActivityRecord, refresh } = actions;
  const common = { records, onOpen: open, onAdd: add, onComplete: complete, query, partial };

  const notesMode = isNotesRoute(active);
  const scope = workspace.noteSpaceRoute || active;
  const exitNotes = () => actions.exitNotes(scope, workspace.selectedNoteOwner);
  const pendingNotes =
    notesMode && workspace.noteSpaceRoute && !error && (loading || loadedView !== active);
  if (!pendingNotes && (loading || loadedView !== active || error)) {
    if (notesMode)
      return (
        <NotesFeedback onExit={exitNotes} preview={workspace.notePreview}>
          {error && !loading ? <ErrorState detail={error} onRetry={() => void refresh()} /> : null}
        </NotesFeedback>
      );
    let feedback = <LoadingState />;
    if (loading || loadedView !== active) {
      if (active === 'calendar')
        feedback = (
          <CalendarPage records={{ Task: [], Event: [] }} onOpen={open} onAdd={add} loading />
        );
    } else {
      feedback = <ErrorState detail={error} onRetry={() => void refresh()} />;
    }
    return feedback;
  }
  if (notesMode) {
    const documentId = parseDocumentRoute(active);
    if (documentId && !(records.JournalEntry || []).some((note) => note.id === documentId))
      return (
        <NotesFeedback onExit={exitNotes}>
          <ErrorState detail="NOTE_UNAVAILABLE" onRetry={() => void refresh()} />
        </NotesFeedback>
      );
    return (
      <NotesWorkspace
        key={scope}
        opening={Boolean(pendingNotes && documentId)}
        preview={workspace.notePreview}
        onRefresh={() => void refresh({ background: true })}
        owner={workspace.selectedNoteOwner}
        registry={actions.noteDrafts}
        creation={actions.noteCreation}
        refreshing={workspace.refreshing}
        folderMutations={actions.folderMutations}
        folders={records.NoteFolder || []}
        locks={workspace.folderLocks}
        onPrivacyChange={actions.privacyChanged}
        partial={Boolean(partial.NoteFolder || partial.JournalEntry)}
        scope={scope}
        documentId={documentId}
        initialFolderId={actions.initialFolderId}
        areaId={workspace.noteAreaId}
        records={records.JournalEntry || []}
        query={query}
        onEdit={actions.edit}
        onNavigate={actions.navigate}
        onExit={exitNotes}
        onSearch={actions.search}
        attachments={Boolean(workspace.schema?.attachments)}
      />
    );
  }
  if (dashboard && (active === 'home' || active.startsWith('page:'))) {
    return (
      <DashboardPage
        key={dashboard.page.id}
        dashboard={dashboard}
        onOpen={open}
        onComplete={complete}
        onEdit={actions.edit}
        onAdd={add}
      />
    );
  }
  const taskList = listForRoute(active);
  if (taskList) {
    return (
      <>
        {taskList === reminders && <ReminderSettings settings={actions.reminderSettings} />}
        <TaskListView key={active} {...common} hideSortControl hideStatusFilter />
      </>
    );
  }
  if (active.startsWith('area:')) {
    return (
      <AreaPage
        key={active}
        {...common}
        area={selectedArea}
        mode={workspace.areaMode}
        issue={workspace.areaIssue}
        dashboard={dashboard}
        dashboardError={workspace.areaDashboardError}
        catalog={catalog}
        onEdit={actions.edit}
        subjects={records.CollectionRecord || []}
        onEditSubject={editSubject}
        partial={partial}
        pending={pendingTasks}
        onSubjectToggle={toggleSubject}
        onNavigate={actions.navigate}
        subjectLoading={subjectLoading}
        subjectErrors={workspace.subjectErrors}
        onRefresh={() => void refresh()}
        historyCursors={workspace.historyCursors}
        bankHistory={workspace.schema?.bank_history}
      />
    );
  }
  if (active.startsWith('subject:'))
    return <SubjectPage {...common} subject={selectedSubject} onEdit={editSubject} />;
  if (active.startsWith('project:'))
    return <ProjectPage key={active} {...common} project={selectedProject} view={projectView} />;
  if (active.startsWith('goal:'))
    return <GoalPage {...common} goal={selectedGoal} partial={partial} onEdit={actions.edit} />;
  if (active.startsWith('collection:')) {
    return (
      <CollectionPage
        collection={selectedCollection}
        rows={records.CollectionRecord || []}
        onOpen={open}
        onAdd={add}
        onEdit={actions.edit}
        query={query}
        partial={partial.CollectionRecord}
      />
    );
  }
  switch (active) {
    case 'search':
      return (
        <SearchPage
          records={records}
          partial={partial}
          onOpen={open}
          onNavigate={actions.navigate}
        />
      );
    case 'tasks':
      return <FiltersPage {...common} catalog={catalog} partial={partial} />;
    case 'pages':
      return <PagesIndex {...common} partial={partial} />;
    case 'home':
      return (
        <>
          {homeChoice?.conflict && (
            <p className="warning">
              More than one layout is assigned. Showing the default Overview.
            </p>
          )}
          {homeChoice?.partial && (
            <p className="warning">Some layouts are unavailable. Showing the default Overview.</p>
          )}
          <OverviewPage {...common} partial={partial} />
        </>
      );
    case 'archive':
      return (
        <ArchivePage
          tasks={records.Task || []}
          sections={records.Section || []}
          records={records}
          errors={workspace.archiveErrors}
          partial={Object.values(partial).some(Boolean)}
          query={query}
          onRestore={actions.archiveTask}
          onRestoreRecord={actions.edit}
          onRefresh={() => void refresh()}
        />
      );
    case 'completed':
      return (
        <CompletedPage
          tasks={records.Task || []}
          partial={partial.Task}
          query={query}
          onOpen={open}
          onComplete={complete}
        />
      );
    case 'activity':
      return (
        <ActivityPage
          items={activityItems}
          cursor={activityCursor}
          busy={activityBusy}
          onMore={moreActivity}
          onOpen={openActivityRecord}
        />
      );
    case 'areas':
      return <AreasPage areas={areas} onOpen={open} onAdd={add} />;
    case 'today':
      return (
        <TodayPage
          {...common}
          todayTasks={todayTasks}
          tracker={actions.tracker}
          catalog={catalog?.records}
          catalogReady={Boolean(catalog?.ready || catalog?.error)}
          sections={workspace.sections}
          pendingKinds={workspace.pendingKinds}
          refreshing={workspace.refreshing}
        />
      );
    case 'week':
      return (
        <WeekView
          weekNavigation={weekNavigation}
          tasks={(records.Task ?? []).filter(
            (task) => isOpenTask(task) && matchesRecord(task, query),
          )}
          onAdd={add}
          onOpen={open}
          onComplete={complete}
          onMoveDate={moveTaskDate}
          onArchive={actions.archiveTask}
          moves={actions.moves}
          onRetryMove={actions.retryMove}
          projects={catalog?.records?.Project || []}
          catalog={catalog?.records}
          catalogReady={Boolean(catalog?.ready || catalog?.error)}
          sections={workspace.sections}
          pending={pendingTasks}
        />
      );
    case 'calendar':
      return (
        <CalendarPage
          records={records}
          partial={partial}
          onOpen={open}
          onAdd={add}
          query={query}
          onMoveDate={moveTaskDate}
          moves={actions.moves}
          pending={pendingTasks}
        />
      );
    case 'inbox':
      return <InboxPage {...common} partial={partial} sortMode={inboxSort} />;
    case 'habits':
      return <HabitsPage {...common} tracker={actions.tracker} />;
    case 'collections':
      return <CollectionsPage collections={collections} onOpen={open} onAdd={add} />;
    case 'finance':
      return (
        <FinancePage
          {...common}
          historyCursors={workspace.historyCursors}
          bankHistory={workspace.schema?.bank_history}
          onRefresh={() => void refresh({ background: true })}
        />
      );
    case 'integrations':
      return (
        <MultiKindView
          {...common}
          onAdd={undefined}
          title="Integrations"
          kinds={[
            'ContextDocument',
            'ExternalReference',
            'IntegrationState',
            'IntegrationOperation',
          ]}
        />
      );
    default: {
      const kind = recordKindByView[active] || 'Task';
      return (
        <DataView
          key={active}
          {...common}
          kind={kind}
          onAdd={kind === 'Goal' || readOnlyRecordKinds.has(kind) ? undefined : add}
        />
      );
    }
  }
}
