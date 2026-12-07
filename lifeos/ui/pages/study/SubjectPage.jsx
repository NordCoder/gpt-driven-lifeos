import React from 'react';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function SubjectPage({ subject, records, onOpen, onAdd, onComplete, query }) {
  const tasks = (records.Task || []).filter((record) => record.data?.subject_id === subject?.id);
  const notes = (records.JournalEntry || []).filter(
    (record) => record.data?.subject_id === subject?.id,
  );
  return (
    <section className="subject-view">
      <div className="view-toolbar">
        <div>
          <span className="kicker">SUBJECT</span>
          <h2>{subject?.title || 'Subject'}</h2>
          <p className="view-description">Tasks, notes and the next useful step in one place.</p>
        </div>
        <button className="add" onClick={() => onAdd('Task', { data: { subject_id: subject.id } })}>
          <span>+</span> New task
        </button>
      </div>
      <div className="subject-columns">
        <div className="subject-column">
          <div className="section-heading">
            <span className="kicker">TASKS</span>
            <h3>{tasks.length} tasks</h3>
          </div>
          <DataView
            kind="Task"
            records={{ Task: tasks }}
            onOpen={onOpen}
            onAdd={(kind, defaults = {}) =>
              onAdd(kind, { ...defaults, data: { ...defaults.data, subject_id: subject.id } })
            }
            onComplete={onComplete}
            query={query}
          />
        </div>
        <div className="subject-column">
          <div className="section-heading">
            <span className="kicker">NOTES</span>
            <h3>{notes.length} notes</h3>
          </div>
          <DataView
            kind="JournalEntry"
            records={{ JournalEntry: notes }}
            onOpen={onOpen}
            onAdd={(kind, defaults = {}) =>
              onAdd(kind, { ...defaults, data: { ...defaults.data, subject_id: subject.id } })
            }
            onComplete={onComplete}
            query={query}
          />
        </div>
      </div>
    </section>
  );
}
