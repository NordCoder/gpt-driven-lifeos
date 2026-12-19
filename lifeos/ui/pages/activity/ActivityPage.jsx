import React, { useId, useRef, useState } from 'react';
import { localDate } from '../../config.mjs';
import { historyDateLabel } from '../../shared/lib/planning-dates.mjs';
import { useLocalDay } from '../../shared/lib/local-clock.mjs';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { Button } from '../../shared/ui/Button.jsx';
import { EmptyState } from '../../shared/ui/EmptyState.jsx';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import styles from './ActivityPage.module.css';

const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });

function actionLabel({ before, after }) {
  if (!before) return 'Created';
  if (!before.archived_at && after.archived_at) return 'Archived';
  if (before.archived_at && !after.archived_at) return 'Restored';
  if (!isTaskDone(before) && isTaskDone(after)) return 'Completed';
  if (isTaskDone(before) && !isTaskDone(after)) return 'Reopened';
  return 'Updated';
}

export function ActivityPage({ items, cursor, busy, onMore, onOpen }) {
  const prefix = useId();
  const today = useLocalDay();
  const request = useRef(null);
  const [opening, setOpening] = useState(null);

  async function choose(button, key, record) {
    if (request.current?.key === key) return;
    const token = { key };
    request.current = token;
    setOpening(key);
    const current = () =>
      request.current === token && button.isConnected && !button.closest('[inert]');
    try {
      await onOpen(record.kind, record, current);
    } finally {
      if (request.current === token) {
        request.current = null;
        setOpening(null);
      }
    }
  }

  return (
    <section className={styles.feed} aria-label="Recent changes">
      {!items.length && !cursor && (
        <EmptyState title="No changes yet" detail="Your workspace changes will appear here." />
      )}
      {items.map((group, index) => {
        const day = localDate(group.created_at);
        const heading = prefix + day;
        const timestamp = new Date(group.created_at);
        return (
          <React.Fragment key={group.request_id}>
            {day !== localDate(items[index - 1]?.created_at) && (
              <h2 id={heading}>
                <time dateTime={day}>{historyDateLabel(day, today)}</time>
              </h2>
            )}
            {group.changes.map((change) => {
              const { after } = change;
              const key = group.request_id + ':' + change.record_id;
              const loading = key === opening;
              return (
                <div className="activity-row" key={change.record_id}>
                  <button
                    className={styles.row}
                    type="button"
                    aria-describedby={heading}
                    aria-busy={loading || undefined}
                    onClick={(event) => void choose(event.currentTarget, key, after)}
                  >
                    <span className={styles.copy}>
                      <span>{after.title}</span>
                      <small>
                        {actionLabel(change)} · {kindLabels[after.kind] || after.kind}
                        {group.channel && (
                          <span data-channel={group.channel}>
                            {' '}
                            · {group.channel === 'mcp' ? 'MCP' : 'Web'}
                          </span>
                        )}
                      </small>
                    </span>
                    <BusyContent busy={loading}>
                      <time dateTime={group.created_at} title={timestamp.toLocaleString()}>
                        {clock.format(timestamp)}
                      </time>
                    </BusyContent>
                  </button>
                </div>
              );
            })}
          </React.Fragment>
        );
      })}
      {cursor && (
        <Button className={styles.more} variant="ghost" busy={busy} onClick={onMore}>
          Load more
        </Button>
      )}
    </section>
  );
}
