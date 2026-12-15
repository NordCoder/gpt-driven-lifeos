import React, { useState } from 'react';
import { CalendarDays, ChevronDown, Plus } from 'lucide-react';
import { matchesRecord } from '../../entities/task/query.mjs';
import { localDate } from '../../config.mjs';
import { overviewTasks } from '../../overview.mjs';
import { InlineTaskAdd } from '../../features/task-editor/InlineTaskAdd.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { useTaskSourceCatalog } from '../../entities/task/useTaskSourceCatalog.mjs';
import { childTaskDefaults } from '../../entities/task/tree.mjs';
import {
  clockLabel,
  shortDateLabel,
  eventDaySegment,
  localNoon,
} from '../../shared/lib/planning-dates.mjs';

export function TodayPage({
  records,
  partial,
  onOpen,
  onComplete,
  onAdd,
  query,
  catalog,
  catalogReady = true,
  sections = [],
  pendingKinds = [],
  refreshing = false,
}) {
  const today = localDate(new Date().toISOString());
  const matches = (record) => matchesRecord(record, query);
  const { overdue, due } = overviewTasks((records.Task || []).filter(matches), today, localDate);
  const sources = useTaskSourceCatalog([...overdue, ...due], catalog, catalogReady);
  const events = (records.Event || [])
    .filter(matches)
    .map((record) => ({ record, segment: eventDaySegment(record, today) }))
    .filter(({ segment }) => segment)
    .sort((a, b) => Date.parse(a.record.data.start) - Date.parse(b.record.data.start));
  const [collapsed, setCollapsed] = useState(false);
  const weekday = new Date(localNoon(today)).toLocaleDateString('en-US', { weekday: 'long' });
  const count = overdue.length + due.length;
  const row = (task) => (
    <TaskRow
      key={task.id}
      record={task}
      destination={taskDestination(task, sources, sections)}
      onOpen={onOpen}
      onComplete={onComplete}
      onAddSubtask={(parent) => onAdd('Task', childTaskDefaults(parent))}
    />
  );
  return (
    <section className="today-page">
      {(partial.Task || partial.Event) && (
        <p className="warning">Today data is partial (250 records per type).</p>
      )}
      {overdue.length > 0 && (
        <section className="today-group today-overdue">
          <h3>
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={() => setCollapsed(!collapsed)}
            >
              Overdue <span>{overdue.length}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
          </h3>
          {!collapsed && overdue.map(row)}
        </section>
      )}
      <section className="today-group">
        <h3 aria-label="Tasks">
          <time dateTime={today}>
            {shortDateLabel(today)} · {weekday}
          </time>
          <span>
            {count} {count === 1 ? 'task' : 'tasks'}
            {partial.Task ? ' loaded' : ''}
          </span>
        </h3>
        {due.length ? (
          due.map(row)
        ) : (
          <p className="planning-empty">
            {partial.Task
              ? 'No matching tasks in loaded records.'
              : query
                ? 'No matching tasks.'
                : 'Nothing scheduled or due today.'}
          </p>
        )}
        <InlineTaskAdd className="section-add page-task-add" slot="today" onAdd={onAdd} />
      </section>
      <section className="today-group today-events">
        <div className="planning-toolbar">
          <h3>Events</h3>
          <button
            className="ghost-button"
            type="button"
            onClick={() => onAdd('Event', { data: { start: localNoon(today) } })}
          >
            <Plus size={16} aria-hidden="true" /> Add event
          </button>
        </div>
        {events.length ? (
          events.map(({ record, segment }) => (
            <button key={record.id} className="today-event" onClick={() => onOpen('Event', record)}>
              {segment.time ? (
                <time dateTime={segment.time}>{clockLabel(segment.time)}</time>
              ) : (
                <span>Continues</span>
              )}
              <CalendarDays size={16} aria-hidden="true" />
              <span>{record.title}</span>
            </button>
          ))
        ) : (
          <p className="planning-empty">
            {pendingKinds.includes('Event')
              ? refreshing
                ? 'Loading events…'
                : 'Events not loaded. Refresh workspace to retry.'
              : partial.Event
                ? 'No matching events in loaded records.'
                : query
                  ? 'No matching events.'
                  : null}
          </p>
        )}
      </section>
    </section>
  );
}
