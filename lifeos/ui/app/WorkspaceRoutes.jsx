import React from 'react';
import { SearchPage } from '../features/workspace-search/SearchPage.jsx';
import { FiltersPage } from '../features/task-filters/FiltersPage.jsx';
import { GoalPage } from '../pages/goals/GoalPage.jsx';
import { OverviewPage } from '../pages/overview/OverviewPage.jsx';
import { CalendarPage } from '../pages/calendar/CalendarPage.jsx';
import { AreasPage } from '../pages/areas/AreasPage.jsx';
import { AreaPage } from '../pages/areas/AreaPage.jsx';
import { SubjectPage } from '../pages/study/SubjectPage.jsx';
import { ProjectPage } from '../pages/projects/ProjectPage.jsx';
import { CollectionsPage } from '../pages/collections/CollectionsPage.jsx';
import { CollectionPage } from '../pages/collections/CollectionPage.jsx';
import { InboxPage } from '../pages/inbox/InboxPage.jsx';
import { CompletedPage } from '../pages/completed/CompletedPage.jsx';
import { ActivityPage } from '../pages/activity/ActivityPage.jsx';
import WeekView from '../pages/week/WeekPage.jsx';
import { DataView } from '../widgets/record-views/DataView.jsx';
import { MultiKindView } from '../widgets/record-views/MultiKindView.jsx';
import { recordKindByView } from '../shared/config/record-kinds.mjs';
import { todayKey } from '../shared/lib/dates.mjs';
import { taskDay } from '../entities/task/dates.mjs';
import { isTaskDone } from '../entities/task/status.mjs';
import { ErrorState, LoadingState } from '../shared/ui/FeedbackState.jsx';

export function WorkspaceRoutes({ workspace, catalog, actions, query, pendingTasks }) {
  const {
    active,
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
  const common = { records, onOpen: open, onAdd: add, onComplete: complete, query };

  if (loading || loadedView !== active) {
    return active === 'calendar' ? (
      <CalendarPage records={{ Task: [], Event: [] }} onOpen={open} onAdd={add} loading />
    ) : (
      <LoadingState />
    );
  }
  if (error) return <ErrorState detail={error} onRetry={() => void refresh()} />;
  if (active.startsWith('area:')) {
    return (
      <AreaPage
        key={active}
        {...common}
        area={selectedArea}
        catalog={catalog}
        onEdit={actions.edit}
        subjects={records.CollectionRecord || []}
        onEditSubject={editSubject}
        partial={partial}
        pending={pendingTasks}
        onSubjectToggle={toggleSubject}
        subjectLoading={subjectLoading}
      />
    );
  }
  if (active.startsWith('subject:')) return <SubjectPage {...common} subject={selectedSubject} />;
  if (active.startsWith('project:'))
    return (
      <ProjectPage {...common} project={selectedProject} catalog={catalog} onEdit={actions.edit} />
    );
  if (active.startsWith('goal:'))
    return <GoalPage {...common} goal={selectedGoal} partial={partial} onEdit={actions.edit} />;
  if (active.startsWith('collection:')) {
    return (
      <CollectionPage
        collection={selectedCollection}
        rows={records.CollectionRecord || []}
        onOpen={open}
        onAdd={add}
      />
    );
  }
  switch (active) {
    case 'search':
      return <SearchPage records={records} partial={partial} onOpen={open} />;
    case 'tasks':
      return <FiltersPage {...common} catalog={catalog} partial={partial} />;
    case 'home':
      return <OverviewPage {...common} partial={partial} />;
    case 'completed':
      return (
        <CompletedPage
          tasks={records.Task || []}
          partial={partial.Task}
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
    case 'week':
      return (
        <WeekView
          tasks={(records.Task ?? []).filter(
            (task) => !isTaskDone(task) && task.data?.status !== 'cancelled',
          )}
          onAdd={add}
          onOpen={open}
          onComplete={complete}
          onMoveDate={moveTaskDate}
          pending={pendingTasks}
        />
      );
    case 'calendar':
      return <CalendarPage records={records} onOpen={open} onAdd={add} />;
    case 'inbox':
      return <InboxPage {...common} partial={partial} />;
    case 'collections':
      return <CollectionsPage collections={collections} onOpen={open} onAdd={add} />;
    case 'finance':
      return <MultiKindView {...common} title="Finance" kinds={['Expense', 'Income']} />;
    case 'integrations':
      return (
        <MultiKindView
          {...common}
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
      const visibleRecords =
        active === 'today'
          ? {
              Task: (records.Task ?? []).filter(
                (task) =>
                  taskDay(task, [todayKey()]) && !['done', 'cancelled'].includes(task.data.status),
              ),
            }
          : records;
      return (
        <DataView
          key={active}
          {...common}
          kind={recordKindByView[active] || 'Task'}
          records={visibleRecords}
        />
      );
    }
  }
}
