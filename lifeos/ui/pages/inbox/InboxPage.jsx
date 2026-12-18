import React from 'react';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { selectInbox } from './inbox-model.mjs';

export function InboxPage({ records, onOpen, onAdd, onComplete, query, partial, sortMode }) {
  const inbox = selectInbox(records, query, partial);
  return (
    <section className="inbox-page" aria-label="Inbox">
      {!query && (
        <div className="inbox-large-title" aria-hidden="true">
          Inbox
        </div>
      )}
      {inbox.incomplete && (
        <p className="warning" role="status">
          Inbox data is partial (250 records). More tasks may exist.
        </p>
      )}
      <TaskListView
        records={{ Task: inbox.tasks }}
        onOpen={onOpen}
        onAdd={(kind, defaults) => onAdd(kind, { ...defaults, project_id: null })}
        onComplete={onComplete}
        inbox={inbox}
        query={query}
        sortMode={sortMode}
        hideSortControl
      />
    </section>
  );
}
