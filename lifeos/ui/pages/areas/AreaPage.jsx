import React from 'react';
import { DataView } from '../../widgets/record-views/DataView.jsx';
import { MultiKindView } from '../../widgets/record-views/MultiKindView.jsx';
import StudyAccordion from '../study/StudyAccordion.jsx';

export function AreaPage({
  area,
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
  const study = /^(уч[её]ба|study)$/iu.test(area?.title?.trim() || '');
  return (
    <section className="area-detail">
      <div className="view-toolbar">
        <div>
          <span className="kicker">AREA</span>
          <h2>{area?.title || 'Area'}</h2>
          <p className="view-description">
            {area?.data?.description || 'A focused space for related work.'}
          </p>
        </div>
        <button className="add" onClick={() => onAdd('Task', { area_id: area.id })}>
          <span>+</span> New task
        </button>
      </div>
      {study ? (
        <>
          <div className="section-heading">
            <span className="kicker">SUBJECTS</span>
            <h3>Subjects</h3>
          </div>
          <StudyAccordion
            subjects={subjects}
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
