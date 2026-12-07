import React from 'react';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { Button } from '../../shared/ui/Button.jsx';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function SubjectPage({ subject, records, onOpen, onAdd, onComplete, query }) {
  const tasks = (records.Task || []).filter((record) => record.data?.subject_id === subject?.id);
  const notes = (records.JournalEntry || []).filter(
    (record) => record.data?.subject_id === subject?.id,
  );
  return (
    <section className="subject-view">
      <SpaceHeader
        kind="Subject"
        actions={
          <Button onClick={() => onAdd('Task', { data: { subject_id: subject.id } })}>
            <span>+</span> New task
          </Button>
        }
      />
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
