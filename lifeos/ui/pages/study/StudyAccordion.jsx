import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronRight, Pencil, Plus } from 'lucide-react';
import { childTaskDefaults } from '../../entities/task/tree.mjs';
import { statusTone } from './subject-status.mjs';
import { groupSubjectRecords } from './subject-groups.mjs';
import { TaskItem } from './StudyTaskItem.jsx';
import { SubjectSummary } from './SubjectSummary.jsx';
import { NoteItem } from './StudyNoteItem.jsx';

export default function StudyAccordion({
  subjects = [],
  tasks = [],
  notes = [],
  onOpen,
  onEditSubject,
  onAdd,
  onComplete,
  showEmptyAdd = true,
  partial = {},
  onToggle,
  loading = new Set(),
}) {
  const [expanded, setExpanded] = useState(null);
  const groups = useMemo(() => groupSubjectRecords(tasks, notes), [tasks, notes]);
  const taskPartial = partial === true || Boolean(partial?.Task);
  const notePartial = partial === true || Boolean(partial?.JournalEntry);

  if (!subjects.length)
    return (
      <div className="study-empty">
        <span>No subjects yet</span>
        {showEmptyAdd && (
          <button
            type="button"
            className="ghost-button"
            onClick={() => onAdd?.('CollectionRecord')}
          >
            Add subject
          </button>
        )}
      </div>
    );

  return (
    <div className="study-accordion">
      {subjects.map((subject) => {
        const open = expanded === subject.id;
        const subjectTasks = groups.taskMap.get(subject.id) || [];
        const subjectNotes = groups.noteMap.get(subject.id) || [];
        const state = subject.data?.state || subject.data?.status || 'active';
        return (
          <section className={`study-subject${open ? ' is-expanded' : ''}`} key={subject.id}>
            <div className="study-subject-heading">
              <button
                type="button"
                className="study-subject-toggle"
                aria-expanded={open}
                aria-controls={`study-subject-${subject.id}`}
                onClick={() => {
                  setExpanded(open ? null : subject.id);
                  if (open) onToggle?.(subject, false);
                  else {
                    if (expanded) {
                      const previous = subjects.find((item) => item.id === expanded);
                      if (previous) onToggle?.(previous, false);
                    }
                    onToggle?.(subject, true);
                  }
                }}
              >
                <ChevronRight size={17} className="study-chevron" aria-hidden="true" />
                <span className="study-subject-name">{subject.title}</span>
                <span className={`study-subject-state study-state-${statusTone(state)}`}>
                  {state}
                </span>
                <SubjectSummary subject={subject} />
                <span className="study-subject-count">
                  {open && !loading.has(subject.id)
                    ? `${subjectTasks.length} open · ${subjectNotes.length} notes`
                    : ''}
                </span>
              </button>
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
            <div
              className="study-subject-content"
              id={`study-subject-${subject.id}`}
              hidden={!open}
            >
              {loading.has(subject.id) && (
                <p className="study-partial" role="status">
                  Loading…
                </p>
              )}
              <div className="subject-detail-actions">
                <SubjectSummary subject={subject} details />
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => onOpen?.('CollectionRecord', subject)}
                >
                  Open subject <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="study-content-heading">
                <h3>Tasks</h3>
                <button
                  type="button"
                  aria-label={`Add task to ${subject.title}`}
                  title="Add task"
                  onClick={() => onAdd?.('Task', { data: { subject_id: subject.id } })}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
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
              ) : !loading.has(subject.id) ? (
                <p className="study-empty-line">
                  {taskPartial ? 'No tasks in loaded records' : 'No tasks'}
                </p>
              ) : null}
              {taskPartial && <p className="study-partial">Some tasks may not be shown.</p>}
              <div className="study-content-heading study-notes-heading">
                <h3>
                  <BookOpen size={16} aria-hidden="true" />
                  Notes
                </h3>
                <button
                  type="button"
                  aria-label={`Add note to ${subject.title}`}
                  title="Add note"
                  onClick={() => onAdd?.('JournalEntry', { data: { subject_id: subject.id } })}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
              {subjectNotes.length ? (
                subjectNotes.map((note) => <NoteItem key={note.id} note={note} onOpen={onOpen} />)
              ) : !loading.has(subject.id) ? (
                <p className="study-empty-line">
                  {notePartial ? 'No notes in loaded records' : 'No notes'}
                </p>
              ) : null}
              {notePartial && <p className="study-partial">Some notes may not be shown.</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
