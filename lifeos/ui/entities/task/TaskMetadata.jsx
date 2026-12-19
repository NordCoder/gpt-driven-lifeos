import React from 'react';
import { Clock, Hash, Inbox, Repeat2, Tag } from 'lucide-react';
import { labelColor } from './presentation.mjs';
import { TaskDate } from './TaskDate.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';

export function TaskDescription({ record }) {
  const text = record.data?.description?.trim();
  if (!text || text === record.title.trim()) return null;
  return <span className="task-row-description">{text}</span>;
}

function MetadataLine({ children, destination }) {
  const Icon = destination?.kind === 'inbox' ? Inbox : Hash;
  return (
    <span className="task-meta-line">
      {children && <span className="task-meta-items">{children}</span>}
      {destination && (
        <span className="task-meta-destination" title={destination.label}>
          <span className="task-meta-destination-name">{destination.label}</span>
          {destination.appearance ? (
            <RecordAppearance appearance={destination.appearance} size={12} />
          ) : (
            <Icon size={12} aria-hidden="true" />
          )}
        </span>
      )}
    </span>
  );
}

// Preserve semantic groups: mobile uses separate lines; desktop wraps naturally.
// The destination belongs to the last line and never expands the task width.
export function TaskMetadata({
  id,
  dates = [],
  labels = [],
  status,
  repeat,
  duration,
  destination,
}) {
  const details = Boolean(dates.length || status || repeat || duration);
  if (!details && !labels.length && !destination) return null;
  return (
    <span className="task-row-meta" id={id}>
      {details && (
        <MetadataLine destination={!labels.length ? destination : undefined}>
          {dates.map((date) => (
            <TaskDate key={date.key} date={date} />
          ))}
          {duration && (
            <span className="task-row-duration" title="Estimated duration">
              {!dates.some((date) => date.key === 'scheduled' && date.time) && (
                <Clock size={12} aria-hidden="true" />
              )}{' '}
              {duration}
            </span>
          )}
          {status && <span className="task-row-status">{status}</span>}
          {repeat && (
            <span className="task-row-repeat" title={String(repeat)}>
              <Repeat2 size={12} aria-hidden="true" /> {repeat}
            </span>
          )}
        </MetadataLine>
      )}
      {(labels.length > 0 || (!details && destination)) && (
        <MetadataLine destination={destination}>
          {labels.length > 0
            ? labels.map((label) => (
                <span className={'task-row-label label-' + labelColor(label)} key={label}>
                  <Tag size={12} aria-hidden="true" /> {label}
                </span>
              ))
            : null}
        </MetadataLine>
      )}
    </span>
  );
}
