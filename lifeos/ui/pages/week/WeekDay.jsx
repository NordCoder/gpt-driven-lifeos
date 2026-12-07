import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import { weekday, monthDay, scheduledAtNoon } from './week-dates.mjs';
import { WeekTask } from './WeekTask.jsx';

export function WeekDay({ date, tasks, onAdd, pending }) {
  const key = date.key;
  const { setNodeRef, isOver } = useDroppable({ id: key });
  return (
    <section
      ref={setNodeRef}
      id={'week-day-' + key}
      className={`week-view-day${key === date.today ? ' is-today' : ''}${isOver ? ' is-over' : ''}`}
      aria-label={`${weekday.format(date.date)} ${monthDay.format(date.date)}, ${tasks.length} tasks`}
    >
      <header className="week-view-day-head">
        <div className="week-view-day-label">
          <span>{weekday.format(date.date)}</span>
          <b>
            <time dateTime={key}>{date.date.getDate()}</time>
          </b>
        </div>
        <span className="week-view-count" aria-label={`${tasks.length} tasks`}>
          {tasks.length}
        </span>
        {onAdd && (
          <button
            type="button"
            className="week-view-add"
            aria-label={`Add task on ${key}`}
            onClick={() => onAdd('Task', { data: { scheduled_at: scheduledAtNoon(key) } })}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="week-view-day-tasks">
        {tasks.map((task) => (
          <WeekTask
            key={task.id}
            record={task}
            dates={date.weekDates}
            onOpen={date.onOpen}
            onComplete={date.onComplete}
            onMoveDate={date.onMoveDate}
            pending={pending}
          />
        ))}
        {!tasks.length && onAdd && (
          <button
            type="button"
            className="week-view-empty"
            onClick={() => onAdd('Task', { data: { scheduled_at: scheduledAtNoon(key) } })}
          >
            Add a task
          </button>
        )}
      </div>
    </section>
  );
}
