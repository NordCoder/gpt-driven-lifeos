import { habitsForDay, TodayHabits } from '../habits/HabitsPage.jsx';
import React, { useId, useState } from 'react';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { CalendarDays, ChevronDown, Plus } from 'lucide-react';
import { matchesRecord } from '../../entities/task/query.mjs';
import { InlineTaskAdd } from '../../features/task-editor/InlineTaskAdd.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { useTaskSourceCatalog } from '../../entities/task/useTaskSourceCatalog.mjs';
import { childTaskDefaults, orderDayTasks } from '../../entities/task/tree.mjs';
import {
  clockLabel,
  shortDateLabel,
  eventDaySegment,
  localNoon,
} from '../../shared/lib/planning-dates.mjs';

export function TodayPage({
  records,
  todayTasks,
  tracker,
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
  const { today, due, overdue } = todayTasks;
  const matches = (record) => matchesRecord(record, query);

  const sources = useTaskSourceCatalog([...overdue, ...due], catalog, catalogReady);
  const habits = habitsForDay(records, today, matches);
  const events = (records.Event || [])
    .filter(matches)
    .map((record) => ({ record, segment: eventDaySegment(record, today) }))
    .filter(({ segment }) => segment)
    .sort((a, b) => Date.parse(a.record.data.start) - Date.parse(b.record.data.start));
  const otherwiseEmpty =
    !overdue.length && !habits.length && !events.length && !pendingKinds.length;
  const [collapsed, setCollapsed] = useState(false);
  const overdueId = useId();
  const weekday = new Date(localNoon(today)).toLocaleDateString('en-US', { weekday: 'long' });

  const row = (task, groupDay) => (
    <TaskRow
      key={task.id}
      record={task}
      groupDay={groupDay}
      destination={taskDestination(task, sources, sections)}
      onOpen={onOpen}
      onComplete={onComplete}
      onAddSubtask={(parent) => onAdd('Task', childTaskDefaults(parent))}
    />
  );
  return (
    <section className="today-page">
      {partial.Event && <p className="warning">Only the first 250 events are shown.</p>}
      {overdue.length > 0 && (
        <section className="today-group today-overdue">
          <h3>
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-controls={overdueId}
              onClick={() => setCollapsed((value) => !value)}
            >
              Overdue <span>{overdue.length}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
          </h3>
          <AnimatedDisclosure open={!collapsed} id={overdueId}>
            {overdue.map((task) => row(task))}
          </AnimatedDisclosure>
        </section>
      )}
      <section className="today-group">
        <h3 aria-label="Tasks">
          <time dateTime={today}>
            {shortDateLabel(today)} · {weekday}
          </time>
        </h3>
        {orderDayTasks(due, today).map((task) => row(task, today))}
        {!due.length && (partial.Task || query || otherwiseEmpty) && (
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
      <TodayHabits rows={habits} {...{ tracker, today, onOpen }} />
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
