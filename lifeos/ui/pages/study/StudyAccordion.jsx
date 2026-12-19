import React, { useMemo, useState } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { BookOpen, ChevronRight, Pencil, Plus } from 'lucide-react';
import { childTaskDefaults } from '../../entities/task/tree.mjs';
import { statusTone } from './subject-status.mjs';
import { groupSubjectRecords } from './subject-groups.mjs';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { InlineTaskAdd } from '../../features/task-editor/InlineTaskAdd.jsx';
import { TaskItem } from './StudyTaskItem.jsx';
import { SubjectSummary } from './SubjectSummary.jsx';

export default function StudyAccordion({
  subjects = [],
  tasks = [],
  onOpenNotes,
  onOpen,
  onEditSubject,
  onAdd,
  onComplete,
  issue,
  onRefresh,
  partial = {},
  onToggle,
  loading = new Set(),
  errors = {},
}) {
  const [expanded, setExpanded] = useState(() => new Set());
  const groups = useMemo(() => groupSubjectRecords(tasks, []), [tasks]);
  const taskPartial = partial === true || Boolean(partial?.Task);

  const allOpen = subjects.every((subject) => expanded.has(subject.id));
  const toggle = (subject, open) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (open) next.add(subject.id);
      else next.delete(subject.id);
      return next;
    });
    onToggle?.(subject, open);
  };
  const heading = (
    <div className="space-links-heading study-section-heading">
      <h3>Subjects</h3>
      {!issue && subjects.length > 1 && (
        <div className="study-disclosure-tools">
          <button
            type="button"
            className="ghost-button"
            onClick={() => {
              for (const subject of subjects)
                if (expanded.has(subject.id) === allOpen) toggle(subject, !allOpen);
            }}
          >
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      )}
      <button
        className="browse-group-add page-subject-add"
        type="button"
        aria-label="Add subject"
        title="Add subject"
        disabled={Boolean(issue)}
        onClick={() => onAdd('CollectionRecord', { subjectCreation: true })}
      >
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );

  if (issue || !subjects.length)
    return (
      <>
        {heading}
        {issue ? (
          <div className="warning" role="alert">
            Could not load subjects ({issue}). Check the subject list in Edit area or refresh.
            <button type="button" className="ghost-button" onClick={onRefresh}>
              Retry subjects
            </button>
          </div>
        ) : (
          <div className="study-empty">
            {partial?.CollectionRecord ? 'No subjects in loaded records' : 'No subjects yet'}
          </div>
        )}
      </>
    );

  return (
    <div className="study-accordion browse-list">
      {heading}
      <div className="browse-card">
        {subjects.map((subject) => {
          const open = expanded.has(subject.id);
          const subjectTasks = groups.taskMap.get(subject.id) || [];
          const failed = errors[subject.id];
          const state = subject.data?.state || subject.data?.status || 'active';
          return (
            <section className={`study-subject${open ? ' is-expanded' : ''}`} key={subject.id}>
              <div
                className="study-subject-heading"
                aria-busy={loading.has(subject.id) || undefined}
              >
                <button
                  type="button"
                  className="study-subject-toggle browse-row"
                  aria-expanded={open}
                  aria-controls={`study-subject-${subject.id}`}
                  onClick={() => toggle(subject, !open)}
                >
                  <span className="browse-icon">
                    <ChevronRight size={17} className="study-chevron" aria-hidden="true" />
                  </span>
                  <span className="study-subject-name browse-row-label">{subject.title}</span>
                  {state !== 'active' && (
                    <span className={`study-subject-state study-state-${statusTone(state)}`}>
                      {state}
                    </span>
                  )}
                  <SubjectSummary subject={subject} />
                </button>
                {loading.has(subject.id) && (
                  <Spinner className="study-subject-spinner" label={`Loading ${subject.title}`} />
                )}
                <button
                  type="button"
                  className="study-subject-edit"
                  aria-label={`Edit subject ${subject.title}`}
                  title="Edit subject"
                  onClick={() => onEditSubject?.(subject)}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
              </div>
              <AnimatedDisclosure open={open} id={`study-subject-${subject.id}`}>
                <div className="study-subject-content">
                  {failed && !loading.has(subject.id) && (
                    <div className="study-partial" role="alert">
                      Subject data could not be refreshed: {failed}.
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => onToggle?.(subject, true)}
                      >
                        Retry {subject.title}
                      </button>
                    </div>
                  )}
                  <SubjectSummary subject={subject} details detailsOnly />
                  <div className="study-content-heading">
                    <h3>Tasks</h3>
                  </div>
                  {subjectTasks.length ? (
                    subjectTasks.map((task) => (
                      <TaskItem
                        key={task.id}
                        task={task}
                        onOpen={onOpen}
                        onComplete={onComplete}
                        onAddSubtask={(parent) => onAdd?.('Task', childTaskDefaults(parent))}
                      />
                    ))
                  ) : !loading.has(subject.id) && !failed ? (
                    <p className="study-empty-line">
                      {taskPartial ? 'No tasks in loaded records' : 'No tasks'}
                    </p>
                  ) : null}
                  {onAdd && open && (
                    <InlineTaskAdd
                      slot={'subject:' + subject.id}
                      label={'Add task to ' + subject.title}
                      defaults={{ data: { subject_id: subject.id } }}
                      onAdd={onAdd}
                    />
                  )}
                  {taskPartial && <p className="study-partial">Some tasks may not be shown.</p>}
                  <button
                    className="browse-row study-notes-link"
                    type="button"
                    aria-label={'Notes for ' + subject.title}
                    onClick={() => onOpenNotes(subject)}
                  >
                    <span className="browse-icon">
                      <BookOpen size={16} aria-hidden="true" />
                    </span>
                    <span className="browse-row-label">Notes</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </AnimatedDisclosure>
            </section>
          );
        })}
      </div>
    </div>
  );
}
