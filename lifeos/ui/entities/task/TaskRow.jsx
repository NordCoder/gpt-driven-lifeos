import React, { useContext } from 'react';
import { CalendarDays, Check, Clock, Repeat2, Tag } from 'lucide-react';
import { CompletionContext, PendingContext } from './contexts.mjs';
import { isTaskDone } from './status.mjs';
import { labelColor, taskDates, taskLabels, taskPriority } from './presentation.mjs';
import { statusText } from '../record/presentation.mjs';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';

export function TaskRow({ record, onOpen, onComplete, onAddSubtask }) {
  const pending = useContext(PendingContext).has(record.id);
  const phase = useContext(CompletionContext).get(record.id);
  const complete = isTaskDone(record);
  const data = record.data || {};
  const priority = taskPriority(data.priority);
  const dates = taskDates(data);
  const labels = taskLabels(data.labels);
  const status =
    data.status && !['todo', 'done', 'completed'].includes(data.status.toLowerCase())
      ? data.status
      : '';
  const actions = [
    { label: 'Edit task', onSelect: () => onOpen('Task', record) },
    ...(onAddSubtask ? [{ label: 'Add subtask', onSelect: () => onAddSubtask(record) }] : []),
  ];
  return (
    <div
      className={'task task-row' + (complete ? ' is-complete' : '') + (phase ? ' is-' + phase : '')}
      data-completion-phase={phase}
    >
      <div className="task-row-inner">
        <button
          type="button"
          className={'task-row-check priority-' + priority}
          aria-label={complete ? `Reopen ${record.title}` : `Complete ${record.title}`}
          title={priority === 'normal' ? undefined : priority + ' priority'}
          disabled={!onComplete || pending}
          aria-busy={pending || undefined}
          onClick={() => onComplete?.(record)}
        >
          <span className="task-row-circle">
            <Check size={13} strokeWidth={2.2} aria-hidden="true" />
          </span>
        </button>
        <div className="task-row-content">
          <button
            type="button"
            className="task-row-title"
            disabled={pending}
            onClick={() => onOpen('Task', record)}
          >
            {record.title}
          </button>
          {(dates.length > 0 || labels.length > 0 || status || data.repeat) && (
            <div className="task-row-meta">
              {dates.map((date) => (
                <time
                  key={date.key}
                  className={'task-row-date tone-' + date.tone}
                  dateTime={date.date}
                  title={date.title + ': ' + date.date}
                >
                  {date.key === 'deadline' ? (
                    <CalendarDays size={13} aria-hidden="true" />
                  ) : (
                    <Clock size={13} aria-hidden="true" />
                  )}
                  <span>
                    {date.key === 'scheduled' ? 'Scheduled ' : ''}
                    {date.label}
                  </span>
                </time>
              ))}
              {status && <span className="task-row-status">{statusText(status)}</span>}
              {data.repeat && (
                <span className="task-row-repeat" title={String(data.repeat)}>
                  <Repeat2 size={13} aria-hidden="true" /> {data.repeat}
                </span>
              )}
              {labels.map((label) => (
                <span className={'task-row-label label-' + labelColor(label)} key={label}>
                  <Tag size={12} aria-hidden="true" /> {label}
                </span>
              ))}
            </div>
          )}
        </div>
        <ActionMenu label={`Actions for ${record.title}`} actions={actions} disabled={pending} />
      </div>
    </div>
  );
}
