import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { InlineTaskAdd } from '../../features/task-editor/InlineTaskAdd.jsx';
import { weekday, monthDay, scheduledAtNoon } from './week-dates.mjs';
import { WeekTask, WeekTaskCard } from './WeekTask.jsx';
import { Plus } from 'lucide-react';

function DayHeading({ date, count }) {
  return (
    <header className="week-view-day-head">
      <h3 className="week-view-day-label">
        <time dateTime={date.key}>{monthDay.format(date.date)}</time>
        {date.key === date.today && <span className="week-today-label">· Today</span>}
        <span className="week-day-name">
          · {date.date.toLocaleDateString('en-US', { weekday: 'long' })}
        </span>
      </h3>
      {count > 0 && <span className="week-view-count">{count}</span>}
    </header>
  );
}

// A neighbor is a visual projection only: no draggable IDs, task actions,
// duplicate day IDs, add handlers or focusable controls.
export function WeekDayPreview({ date, tasks, destination, canAdd }) {
  return (
    <div className="week-preview-day" data-day={date.key}>
      <DayHeading date={date} count={tasks.length} />
      <div className="week-view-day-tasks">
        {tasks.map((task) => (
          <div key={task.id} className="week-view-task">
            <div className="week-task-body">
              <WeekTaskCard record={task} destination={destination(task)} overlay dragDisabled />
            </div>
          </div>
        ))}
        {canAdd && (
          <span className="week-view-empty">
            <Plus size={15} aria-hidden="true" /> Add task
          </span>
        )}
      </div>
    </div>
  );
}

export function WeekDay({ date, tasks, onAdd, taskProps, dragging }) {
  const key = date.key;
  const { setNodeRef, isOver } = useDroppable({ id: key });
  return (
    <section
      ref={setNodeRef}
      id={'week-day-' + key}
      className={`week-view-day${key === date.today ? ' is-today' : ''}${isOver ? ' is-over' : ''}`}
      aria-label={`${weekday.format(date.date)} ${monthDay.format(date.date)}, ${tasks.length} tasks`}
    >
      <DayHeading date={date} count={tasks.length} />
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
          <InlineTaskAdd
            slot={'day:' + key}
            defaults={{ data: { scheduled_at: scheduledAtNoon(key) } }}
            className="week-view-empty"
            label={'Add task on ' + key}
            onAdd={onAdd}
          />
        )}
      </div>
    </section>
  );
}
