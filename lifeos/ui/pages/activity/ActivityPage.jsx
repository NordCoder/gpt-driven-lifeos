import React from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';

export function ActivityPage({ items, cursor, busy, onMore, onOpen }) {
  return (
    <section className="browse-list history-list">
      <div className="view-toolbar browse-group-heading">
        <h2>Recent changes</h2>
      </div>
      <div className="browse-card">
        {items.length ? (
          items
            .flatMap((group) =>
              group.changes.map((change) => ({
                ...change,
                request_id: group.request_id,
                created_at: group.created_at,
                channel: group.channel,
              })),
            )
            .map((item) => {
              const before = item.before,
                after = item.after;
              const action = !before
                ? 'Created'
                : !before.archived_at && after.archived_at
                  ? 'Archived'
                  : before.archived_at && !after.archived_at
                    ? 'Restored'
                    : !isTaskDone(before) && isTaskDone(after)
                      ? 'Completed'
                      : isTaskDone(before) && !isTaskDone(after)
                        ? 'Reopened'
                        : 'Updated';
              return (
                <div className="activity-row" key={item.request_id + ':' + item.record_id}>
                  <span className="activity-dot" />
                  <button onClick={() => onOpen(after.kind, after)}>
                    <b>{after.title}</b>
                    <small>
                      {action} · {kindLabels[after.kind] || after.kind}
                      {item.channel && (
                        <span className={'activity-channel channel-' + item.channel}>
                          {' '}
                          · {item.channel === 'mcp' ? 'MCP' : 'Web'}
                        </span>
                      )}
                    </small>
                  </button>
                  <time dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleString()}
                  </time>
                </div>
              );
            })
        ) : (
          <Empty title="No changes yet" detail="Your workspace changes will appear here." />
        )}
      </div>
      {cursor && (
        <button
          className="cancel activity-more"
          onClick={onMore}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          <BusyContent busy={busy}>Load more</BusyContent>
        </button>
      )}
    </section>
  );
}
