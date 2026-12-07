import React, { useContext } from 'react';
import { PendingContext } from './contexts.mjs';
import { isTaskDone } from './status.mjs';
import { dueTone, dueLabel } from './dates.mjs';
import { statusClass, statusText } from '../record/presentation.mjs';

export function TaskRow({ record, onOpen, onComplete, onAddSubtask }) {
  const pending = useContext(PendingContext).has(record.id);
  const complete = isTaskDone(record);
  const due = record.data?.due_date || record.data?.scheduled_at?.slice(0, 10);
  return (
    <div
      className={
        'task' + (record.data?.parent_id ? ' subtask' : '') + (complete ? ' is-complete' : '')
      }
    >
      <button
        className="check"
        aria-label={complete ? `Reopen ${record.title}` : `Complete ${record.title}`}
        disabled={!onComplete || pending}
        aria-busy={pending || undefined}
        onClick={() => onComplete?.(record)}
      >
        {complete ? '✓' : ''}
      </button>
      <button className="task-copy" onClick={() => onOpen('Task', record)}>
        <b>{record.title}</b>
        <span className={'task-date task-date-' + dueTone(due)}>{dueLabel(due)}</span>
      </button>
      <span className={'pill status-pill status-' + statusClass(record.data?.status)}>
        {statusText(record.data?.status || 'todo')}
      </span>
      <span className={'priority ' + (record.data?.priority || 'normal')}>
        {record.data?.priority || 'normal'}
      </span>
      {record.data?.repeat && (
        <span className="task-repeat" title={`Repeats ${record.data.repeat}`}>
          ↻ {record.data.repeat}
        </span>
      )}
      {record.data?.labels && (
        <span className="task-tag">#{String(record.data.labels).split(',')[0].trim()}</span>
      )}
      {onAddSubtask && (
        <button
          className="subtask-add"
          aria-label={`Add subtask to ${record.title}`}
          onClick={(event) => {
            event.stopPropagation();
            onAddSubtask(record);
          }}
        >
          +
        </button>
      )}
    </div>
  );
}
