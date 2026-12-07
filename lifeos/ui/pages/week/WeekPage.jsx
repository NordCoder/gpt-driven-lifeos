import React, { useMemo, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { calendarBounds } from '../../config.mjs';
import { monthDay, moveDate, taskDate } from './week-dates.mjs';
import { WeekTask } from './WeekTask.jsx';
import { WeekDay } from './WeekDay.jsx';

function WeekPage({ tasks = [], onAdd, onOpen, onComplete, onMoveDate, pending }) {
  const [offset, setOffset] = useState(0);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const today = calendarBounds().today;
  const dates = useMemo(() => {
    const first = moveDate(calendarBounds().weekStart, offset * 7);
    return Array.from({ length: 7 }, (_, index) => {
      const key = moveDate(first, index);
      return { key, date: new Date(`${key}T12:00:00`), today };
    });
  }, [offset, today]);
  const keys = dates.map((date) => date.key);
  const grouped = new Map(keys.map((key) => [key, []]));
  const backlog = [];
  for (const task of tasks) {
    const date = taskDate(task);
    if (grouped.has(date)) grouped.get(date).push(task);
    else backlog.push(task);
  }
  const weekLabel = `${monthDay.format(dates[0].date)} – ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(dates[6].date)}`;
  const dateRecords = dates.map((date) => ({
    ...date,
    weekDates: dates,
    onOpen,
    onComplete,
    onMoveDate,
  }));
  const onDragEnd = ({ active, over }) => {
    if (!over || !keys.includes(String(over.id))) return;
    const record = tasks.find((task) => task.id === active.id);
    if (record && taskDate(record) !== over.id) onMoveDate?.(record, String(over.id));
  };
  return (
    <section className="week-view" aria-label="Weekly task planner">
      <header className="week-view-heading">
        <div>
          <h2>Week</h2>
          <p>{weekLabel}</p>
        </div>
        <nav className="week-view-navigation" aria-label="Week navigation">
          <button
            type="button"
            aria-label="Previous week"
            title="Previous week"
            onClick={() => setOffset((value) => value - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="week-view-today" onClick={() => setOffset(0)}>
            This week
          </button>
          <button
            type="button"
            aria-label="Next week"
            title="Next week"
            onClick={() => setOffset((value) => value + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </nav>
      </header>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="week-view-grid">
          {dateRecords.map((date) => (
            <WeekDay
              key={date.key}
              date={date}
              tasks={grouped.get(date.key)}
              onAdd={onAdd}
              pending={pending}
            />
          ))}
        </div>
        {backlog.length > 0 && (
          <section className="week-view-backlog" aria-label="Tasks outside this week">
            <h3>Other dates</h3>
            <div className="week-view-backlog-list">
              {backlog.map((task) => (
                <div key={task.id}>
                  <WeekTask
                    record={task}
                    dates={dateRecords}
                    onOpen={onOpen}
                    onComplete={onComplete}
                    onMoveDate={onMoveDate}
                    pending={pending}
                  />
                </div>
              ))}
            </div>
          </section>
        )}
      </DndContext>
    </section>
  );
}

export default WeekPage;
