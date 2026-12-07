import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import { weekday, monthDay, scheduledAtNoon } from './week-dates.mjs';
import { WeekTask } from './WeekTask.jsx';

export function WeekDay({ date, tasks, onAdd, taskProps, dragging }) {
  const key = date.key;
  const { setNodeRef, isOver } = useDroppable({ id: key });
  const add = () => onAdd('Task', { data: { scheduled_at: scheduledAtNoon(key) } });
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
      </header>
      <div className="week-view-day-tasks">
        {tasks.map((task) => (
          <WeekTask key={task.id} record={task} {...taskProps(task)} />
        ))}
        {isOver && dragging && !tasks.some((task) => task.id === dragging.id) && (
          <div
            className="week-drop-placeholder"
            aria-hidden="true"
            style={{ minHeight: dragging.height }}
          />
        )}
        {onAdd && (
          <button
            type="button"
            className="week-view-empty"
            aria-label={'Add task on ' + key}
            onClick={add}
          >
            <Plus size={14} aria-hidden="true" /> Add task
          </button>
        )}
      </div>
    </section>
  );
}
