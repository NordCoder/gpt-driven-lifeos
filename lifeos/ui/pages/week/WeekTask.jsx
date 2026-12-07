import React, { useContext } from 'react';
import { CompletionContext } from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { useDraggable } from '@dnd-kit/core';
import { Circle, CircleCheck } from 'lucide-react';
import { isPending, taskDate, weekday, monthDay } from './week-dates.mjs';

export function WeekTask({ record, onOpen, onComplete, onMoveDate, dates, pending }) {
  const busy = isPending(pending, record);
  const phase = useContext(CompletionContext).get(record.id);
  const complete = isTaskDone(record);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: record.id,
    disabled: busy,
  });
  const scheduledDay = taskDate(record);

  return (
    <article
      ref={setNodeRef}
      className={`week-view-task${isDragging ? ' is-dragging' : ''}${phase ? ' is-' + phase : ''}`}
      data-completion-phase={phase}
    >
      <div className="week-view-task-main">
        <button
          type="button"
          className="week-view-drag"
          aria-label={`Drag ${record.title}; use the date menu to move by keyboard`}
          {...attributes}
          {...listeners}
        >
          <span aria-hidden="true">⠿</span>
        </button>
        <button
          type="button"
          className="week-view-complete"
          aria-label={`${complete ? 'Reopen' : 'Complete'} ${record.title}`}
          disabled={!onComplete || busy}
          aria-busy={busy || undefined}
          onClick={() => onComplete?.(record)}
        >
          {complete || phase ? (
            <CircleCheck size={17} aria-hidden="true" />
          ) : (
            <Circle size={17} aria-hidden="true" />
          )}
        </button>
        <button type="button" className="week-view-title" onClick={() => onOpen?.('Task', record)}>
          {record.title}
        </button>
      </div>
      <div className="week-view-task-meta">
        {record.data?.due_date && (
          <time dateTime={record.data.due_date}>
            {monthDay.format(new Date(`${record.data.due_date}T12:00:00`))}
          </time>
        )}
        <label className="week-view-move-label">
          <span className="week-view-sr-only">Move {record.title} to another day</span>
          <select
            aria-label={`Move ${record.title} to another day`}
            disabled={!onMoveDate || busy}
            value={dates.some((date) => date.key === scheduledDay) ? scheduledDay : ''}
            onChange={(event) => event.target.value && onMoveDate?.(record, event.target.value)}
          >
            <option value="">Move to…</option>
            {dates.map((date) => (
              <option key={date.key} value={date.key}>
                {weekday.format(date.date)} {monthDay.format(date.date)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </article>
  );
}
