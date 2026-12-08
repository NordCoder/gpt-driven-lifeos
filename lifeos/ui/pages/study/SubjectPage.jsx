import React from 'react';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { SubjectSummary } from './SubjectSummary.jsx';
import { Button } from '../../shared/ui/Button.jsx';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function SubjectPage({ subject, records, onOpen, onAdd, onComplete, query, onEdit }) {
  const tasks = (records.Task || []).filter((record) => record.data?.subject_id === subject?.id);
  const notes = (records.JournalEntry || []).filter(
    (record) => record.data?.subject_id === subject?.id,
  );
  return (
    <section className="subject-view">
      <SpaceHeader
        kind="Subject"
        record={subject}
        onEdit={onEdit}
        actions={
          <Button onClick={() => onAdd('Task', { data: { subject_id: subject.id } })}>
            <span>+</span> New task
          </Button>
        }
      >
        <SubjectSummary subject={subject} details />
      </SpaceHeader>
      <div className="subject-columns">
        <div className="subject-column">
          <DataView
            kind="Task"
            records={{ Task: tasks }}
            onOpen={onOpen}
            onAdd={(kind, defaults = {}) =>
              onAdd(
                kind,
                defaults.preserveScope
                  ? defaults
                  : { ...defaults, data: { subject_id: subject.id, ...defaults.data } },
              )
            }
            onComplete={onComplete}
            query={query}
          />
        </div>
        <div className="subject-column">
          <DataView
            kind="JournalEntry"
            title="Notes"
            records={{ JournalEntry: notes }}
            onOpen={onOpen}
            onAdd={(kind, defaults = {}) =>
              onAdd(
                kind,
                defaults.preserveScope
                  ? defaults
                  : { ...defaults, data: { subject_id: subject.id, ...defaults.data } },
              )
            }
            onComplete={onComplete}
            query={query}
          />
        </div>
      </div>
    </section>
  );
}
