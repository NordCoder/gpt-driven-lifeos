import React from 'react';
import { FileText } from 'lucide-react';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { selectInbox } from './inbox-model.mjs';

function CaptureRow({ record, onOpen }) {
  return (
    <div className="inbox-capture-row">
      <span className="inbox-capture-icon" aria-hidden="true">
        <FileText size={17} />
      </span>
      <button
        className="inbox-capture-copy"
        type="button"
        onClick={() => onOpen('Capture', record)}
      >
        <span className="inbox-capture-title">{record.title}</span>
        <span className="inbox-capture-meta">
          Capture
          {record.data?.body && (
            <span className="inbox-capture-preview"> · {record.data.body}</span>
          )}
        </span>
      </button>
    </div>
  );
}

export function InboxPage({ records, onOpen, onAdd, onComplete, query, partial }) {
  const inbox = selectInbox(records, query, partial);
  return (
    <section className="inbox-page" aria-label="Inbox">
      {inbox.incomplete && (
        <p className="warning" role="status">
          Inbox data is partial (250 records per source). More items may exist.
        </p>
      )}
      <TaskListView
        records={{ Task: inbox.tasks }}
        onOpen={onOpen}
        onAdd={(kind, defaults) =>
          onAdd(kind, kind === 'Task' ? { ...defaults, project_id: null } : defaults)
        }
        onComplete={onComplete}
        inbox={{
          ...inbox,
          captureRows: inbox.captures.map((record) => (
            <CaptureRow key={record.id} record={record} onOpen={onOpen} />
          )),
        }}
      />
    </section>
  );
}
