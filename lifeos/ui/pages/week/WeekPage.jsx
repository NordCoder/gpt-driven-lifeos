import React, { useMemo, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { DateNavigation } from '../../shared/ui/DateNavigation.jsx';
import { weekRangeLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarBounds } from '../../config.mjs';
import { moveDate, taskDate } from './week-dates.mjs';
import { WeekTask } from './WeekTask.jsx';
import { WeekDay } from './WeekDay.jsx';

function WeekPage({ tasks = [], onAdd, onOpen, onComplete, onMoveDate, pending, partial }) {
  const [offset, setOffset] = useState(0);
  const [showBacklog, setShowBacklog] = useState(true);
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
  const weekLabel = weekRangeLabel(dates[0].date, dates[6].date);
  const planned = tasks.length - backlog.length;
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
      <header className="week-view-heading planning-toolbar">
        <div>
          <p className="planning-title" aria-live="polite">
            {weekLabel}
          </p>
          <span className="planning-caption">
            {planned} tasks this week · {backlog.length} outside this week
          </span>
        </div>
        <DateNavigation
          unit="week"
          currentLabel="This week"
          onPrevious={() => setOffset((value) => value - 1)}
          onCurrent={() => setOffset(0)}
          onNext={() => setOffset((value) => value + 1)}
        />
      </header>
      {partial && <p className="warning">Only the first 250 tasks are shown.</p>}
      <nav className="week-day-jump" aria-label="Jump to day">
        {dateRecords.map((date) => (
          <button
            key={date.key}
            type="button"
            aria-label={'Jump to ' + date.key}
            aria-current={date.key === today ? 'date' : undefined}
            onClick={() =>
              document.getElementById('week-day-' + date.key)?.scrollIntoView({ block: 'start' })
            }
          >
            <small>{date.date.toLocaleDateString('en-US', { weekday: 'short' })}</small>
            <b>{date.date.getDate()}</b>
            <span>{grouped.get(date.key).length || '—'}</span>
          </button>
        ))}
      </nav>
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
            <button
              type="button"
              className="week-backlog-toggle"
              aria-expanded={showBacklog}
              onClick={() => setShowBacklog((value) => !value)}
            >
              Other dates &amp; unscheduled <small>{backlog.length}</small>
            </button>
            {showBacklog && (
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
            )}
          </section>
        )}
      </DndContext>
    </section>
  );
}

export default WeekPage;
