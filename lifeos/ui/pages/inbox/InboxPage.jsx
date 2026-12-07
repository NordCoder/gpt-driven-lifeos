import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';

export function InboxPage({ records, onOpen, onAdd, onComplete, query, partial }) {
  const captures = (records.Capture || []).filter(
    (item) =>
      item.data?.status !== 'processed' &&
      (item.title + ' ' + (item.data?.body || ''))
        .toLocaleLowerCase()
        .includes((query || '').toLocaleLowerCase()),
  );
  const tasks = (records.Task || []).filter((task) => !task.project_id);
  return (
    <section className="inbox-page">
      {partial?.Task && <p className="warning">Only the first 250 tasks are shown.</p>}
      <TaskListView
        records={{ Task: tasks }}
        onOpen={onOpen}
        onAdd={(kind, defaults) => onAdd(kind, { ...defaults, project_id: null })}
        onComplete={onComplete}
        query={query}
      />
      <div className="inbox-captures">
        <div className="view-toolbar">
          <div>
            <span className="kicker">CAPTURES</span>
            <h2>
              {captures.length} {captures.length === 1 ? 'item' : 'items'}
            </h2>
          </div>
          <button className="add" onClick={() => onAdd('Capture')}>
            <Icon name="plus" />
            New capture
          </button>
        </div>
        {captures.length ? (
          <div className="inbox-list">
            {captures.map((item) => (
              <div className="task inbox-row" key={item.id}>
                <Icon name="inbox" />
                <button className="task-copy" onClick={() => onOpen('Capture', item)}>
                  <b>{item.title}</b>
                  {item.data?.body && <span>{item.data.body}</span>}
                </button>
                <button className="text-button" onClick={() => onOpen('Capture', item)}>
                  Open
                </button>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title={query ? 'No matches' : 'Your inbox is clear'}
            detail={query ? 'Try a different search.' : 'Capture a thought when you need to.'}
            onAdd={() => onAdd('Capture')}
          />
        )}
      </div>
    </section>
  );
}
