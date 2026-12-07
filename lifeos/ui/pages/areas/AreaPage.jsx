import React from 'react';
import { DataView } from '../../widgets/record-views/DataView.jsx';
import { MultiKindView } from '../../widgets/record-views/MultiKindView.jsx';
import { organizeArea } from '../../entities/goal/progress.mjs';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { AreaGoals } from './AreaGoals.jsx';
import { SpaceLinks } from '../../features/workspace-navigation/SpaceLinks.jsx';
import StudyAccordion from '../study/StudyAccordion.jsx';

export function AreaPage({
  area,
  catalog,
  onEdit,
  subjects,
  records,
  onOpen,
  onEditSubject,
  onAdd,
  onComplete,
  partial,
  pending,
  onSubjectToggle,
  subjectLoading,
}) {
  if (!area) return <p>Area unavailable</p>;
  const space = organizeArea(area.id, catalog?.records);
  const study = /^(уч[её]ба|study)$/iu.test(area?.title?.trim() || '');
  return (
    <section className="area-detail">
      <SpaceHeader kind="Area" record={area} onEdit={onEdit} />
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
        <p className="planning-caption" role="status">
          Loading goals and projects…
        </p>
      )}
      {study ? (
        <>
          <div className="space-links-heading study-section-heading">
            <h3>Subjects</h3>
            <button
              className="ghost-button"
              type="button"
              onClick={() => onAdd('CollectionRecord')}
            >
              + Add subject
            </button>
          </div>
          <StudyAccordion
            subjects={subjects}
            showEmptyAdd={false}
            tasks={records.Task || []}
            notes={records.JournalEntry || []}
            onOpen={onOpen}
            onEditSubject={onEditSubject}
            onAdd={onAdd}
            onComplete={onComplete}
            partial={partial}
            pending={pending}
            onToggle={onSubjectToggle}
            loading={subjectLoading}
          />
        </>
      ) : /^(финансы|finance)$/iu.test(area?.title?.trim() || '') ? (
        <MultiKindView
          title="Finance"
          kinds={['Expense', 'Income']}
          records={records}
          onOpen={onOpen}
          onAdd={(kind) => onAdd(kind, { area_id: area.id })}
          query=""
        />
      ) : (
        <DataView
          kind="Task"
          records={records}
          onOpen={onOpen}
          onAdd={(kind, defaults = {}) => onAdd(kind, { ...defaults, area_id: area.id })}
          onComplete={onComplete}
          query=""
        />
      )}
    </section>
  );
}
