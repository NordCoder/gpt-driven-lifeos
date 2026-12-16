import React from 'react';
import { InlineTaskAdd } from '../../features/task-editor/InlineTaskAdd.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import { localNoon } from '../../shared/lib/planning-dates.mjs';
import { localDate as dateKey } from '../../config.mjs';
import { todayKey as localDate } from '../../shared/lib/dates.mjs';
import { greeting, overviewTasks } from '../../overview.mjs';

export function OverviewPage({ records, onAdd, onOpen, onComplete, partial }) {
  const today = localDate(),
    { overdue, due } = overviewTasks(records.Task || [], today, dateKey);
  return (
    <div className="overview">
      <section className="overview-greeting">
        <time className="kicker" dateTime={today}>
          {new Date().toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </time>
        <h2>{greeting()}</h2>
      </section>
      <section className="overview-tasks">
        {partial.Task && <p className="warning">Only the first 250 tasks are shown.</p>}
        {overdue.length > 0 && (
          <>
            <h3 className="overview-overdue">Overdue</h3>
            {overdue.map((task) => (
              <TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete} />
            ))}
          </>
        )}
        <h3>Today</h3>
        {due.map((task) => (
          <TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete} />
        ))}
        {!due.length && !partial.Task && (
          <p className="overview-empty">Nothing scheduled for today.</p>
        )}
        <InlineTaskAdd
          className="section-add page-task-add"
          slot="overview"
          defaults={{ data: { scheduled_at: localNoon(today) } }}
          onAdd={onAdd}
        />
      </section>
    </div>
  );
}
