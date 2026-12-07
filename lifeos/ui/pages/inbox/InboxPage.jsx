import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';

export function InboxPage({ records, onOpen, onAdd, query }) {
  const captures = (records.Capture || []).filter(
    (item) =>
      item.data?.status !== 'processed' &&
      (item.title + ' ' + (item.data?.body || ''))
        .toLocaleLowerCase()
        .includes((query || '').toLocaleLowerCase()),
  );
  return (
    <section className="task-list-view">
      <div className="view-toolbar">
        <div>
          <span className="kicker">INBOX</span>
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
    </section>
  );
}
