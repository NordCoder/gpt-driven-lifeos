import React from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { DataView } from '../../widgets/record-views/DataView.jsx';
import { FinancePage } from '../finance/FinancePage.jsx';
import { organizeArea } from '../../entities/goal/progress.mjs';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { AreaGoals } from './AreaGoals.jsx';
import { SpaceLinks } from '../../features/workspace-navigation/SpaceLinks.jsx';
import { DashboardPage } from '../../features/dynamic-workspace/DashboardPage.jsx';
import StudyAccordion from '../study/StudyAccordion.jsx';
import { notesRouteFor } from '../../features/notes/notes-routes.mjs';

export function AreaPage({
  area,
  mode,
  issue,
  dashboard,
  dashboardError,
  catalog,
  onEdit,
  subjects,
  subjectCollection,
  records,
  onOpen,
  onEditSubject,
  onAdd,
  onComplete,
  query,
  partial,
  pending,
  onSubjectToggle,
  onNavigate,
  subjectLoading,
  subjectErrors,
  onRefresh,
  historyCursors,
  bankHistory,
}) {
  if (!area) return <p>Area unavailable</p>;
  const space = organizeArea(area.id, catalog?.records);
  const study = mode === 'study';
  const subjectIds = new Set(subjects.map((subject) => subject.id));
  const areaTasks = (records.Task || []).filter(
    (task) =>
      task.area_id === area.id && (!study || issue || !subjectIds.has(task.data?.subject_id)),
  );
  return (
    <section className="area-detail">
      <SpaceHeader kind="Area" record={area} onEdit={onEdit}>
        <p className="planning-caption">
          {mode === 'study' ? 'Study' : mode === 'finance' ? 'Finance' : 'Tasks'} workspace
        </p>
      </SpaceHeader>
      {dashboardError && (
        <p className="warning" role="alert">
          Linked workspace unavailable: {dashboardError}. Edit the area to change its page.
        </p>
      )}
      {dashboard && (
        <DashboardPage
          dashboard={dashboard}
          onOpen={onOpen}
          onComplete={onComplete}
          onEdit={onEdit}
          onAdd={onAdd}
          embedded
        />
      )}
      {catalog?.error && (
        <p className="warning" role="status">
          Workspace list unavailable; showing last loaded records.
        </p>
      )}
      {catalog?.partial && (
        <p className="warning" role="status">
          Workspace list is partial.
        </p>
      )}
      {catalog?.ready ? (
        <>
          <AreaGoals area={area} space={space} onOpen={onOpen} onAdd={onAdd} />
          <SpaceLinks
            title="Independent projects"
            records={space.independentProjects}
            onOpen={onOpen}
            onAdd={() => onAdd('Project', { area_id: area.id })}
          />
        </>
      ) : catalog?.error ? (
        <button className="ghost-button" type="button" onClick={() => void catalog.refresh()}>
          Retry goals and projects
        </button>
      ) : (
        <div className="ui-local-loading">
          <Spinner label="Loading goals and projects" />
        </div>
      )}
      {study && (
        <>
          <div className="space-links-heading study-section-heading">
            <h3>Subjects</h3>
            <button
              className="ghost-button page-subject-add"
              type="button"
              disabled={Boolean(issue)}
              onClick={() => onAdd('CollectionRecord', { subjectCreation: true })}
            >
              + Add subject
            </button>
          </div>
          {issue ? (
            <div className="warning" role="alert">
              Subject collection requires attention: {issue}. Select the correct collection in Edit
              area or refresh.
              <button type="button" className="ghost-button" onClick={onRefresh}>
                Retry subjects
              </button>
            </div>
          ) : (
            <StudyAccordion
              subjects={subjects}
              showEmptyAdd={false}
              tasks={records.Task || []}
              onOpenNotes={(subject) => onNavigate(notesRouteFor(subject))}
              onOpen={onOpen}
              onEditSubject={onEditSubject}
              onAdd={onAdd}
              onComplete={onComplete}
              partial={partial}
              pending={pending}
              onToggle={onSubjectToggle}
              loading={subjectLoading}
              errors={subjectErrors}
            />
          )}
        </>
      )}
      {mode === 'finance' && (
        <FinancePage
          historyCursors={historyCursors}
          bankHistory={bankHistory}
          areaId={area.id}
          onRefresh={onRefresh}
          records={records}
          onOpen={onOpen}
          onAdd={(kind, defaults) => onAdd(kind, { ...defaults, area_id: area.id })}
          query={query}
          partial={partial}
        />
      )}
      <SpaceLinks
        title="Collections"
        records={(records.Collection || []).filter(
          (collection) => collection.id !== subjectCollection?.id,
        )}
        onOpen={onOpen}
        onAdd={() => onAdd('Collection', { area_id: area.id })}
      />
      <div className="area-task-list">
        <h3>Area tasks</h3>
        <DataView
          kind="Task"
          records={{ Task: areaTasks }}
          onOpen={onOpen}
          onAdd={(kind, defaults = {}) =>
            onAdd(kind, defaults.preserveScope ? defaults : { area_id: area.id, ...defaults })
          }
          onComplete={onComplete}
          query={query}
        />
      </div>
    </section>
  );
}
