import { NativeParameter } from '../../features/record-editor/Parameters.jsx';
import { SegmentedControl } from '../../shared/ui/SegmentedControl.jsx';
import { PageAdd } from '../../shared/ui/PageAdd.jsx';
import React, { useState } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { PopoverActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { useNarrowScreen } from '../../shared/ui/useNarrowScreen.mjs';
import { CalendarDays, Layers, Plus } from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
} from '@dnd-kit/core';
import { projectWeekTasks } from '../week/week-model.mjs';
import { CalendarDayTarget } from './CalendarDayTarget.jsx';
import { localDate } from '../../config.mjs';
import { useLocalDay } from '../../shared/lib/local-clock.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { DateNavigation } from '../../shared/ui/DateNavigation.jsx';
import {
  dayLabel,
  localNoon,
  monthDays,
  monthLabel,
  weekRangeLabel,
} from '../../shared/lib/planning-dates.mjs';
import { CalendarEntry, layerIcons } from './CalendarEntry.jsx';
import { CalendarTimeline } from './CalendarTimeline.jsx';
import {
  calendarEntries,
  calendarLayers,
  calendarWeek,
  navigateCalendar,
  calendarCreateDefaults,
} from './calendar-model.mjs';

const compactDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const quickActions = {
  events: 'Quick add event',
  scheduled: 'Quick add task',
  deadlines: 'Quick add deadline',
};
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const modes = [
  ['month', 'Month'],
  ['week', 'Week'],
  ['day', 'Day'],
];
const collision = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

export function CalendarPage({
  records,
  onOpen,
  onAdd,
  loading = false,
  partial = {},
  query = '',
  onMoveDate,
  moves,
  pending,
}) {
  const today = useLocalDay();
  const [mode, setMode] = useState('month');
  const narrow = useNarrowScreen();
  const compactLayers = narrow && mode !== 'month';
  const [layerChoices, setLayers] = useState({ events: true, deadlines: false });
  // Keep the month uncluttered. A user's explicit choice wins in every view.
  const layers = { scheduled: mode !== 'month', ...layerChoices };
  const layerActions = calendarLayers.map(([key, label]) => ({
    key,
    label,
    icon: layerIcons[key],
    selected: layers[key],
    onSelect: () => setLayers((value) => ({ ...value, [key]: !layers[key] })),
  }));
  const quickLayer = Object.keys(quickActions).find((type) => layers[type]) || 'events';
  const [activeDay, setSelected] = useState(today);
  const [timeError, setTimeError] = useState('');
  const [dragging, setDragging] = useState(null);
  const [moveDraft, setMoveDraft] = useState(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const month = new Date(localNoon(activeDay));
  const days = monthDays(month);
  const week = calendarWeek(activeDay);
  const visibleDays = mode === 'week' ? week : [activeDay];
  const byDay = calendarEntries(
    {
      Task: projectWeekTasks(records.Task || [], moves).filter((row) => matchesRecord(row, query)),
      Event: (records.Event || []).filter((row) => matchesRecord(row, query)),
    },
    layers,
    mode === 'month' ? days.map(({ key }) => key) : visibleDays,
  );
  const entries = byDay.get(activeDay) || [];
  const title =
    mode === 'month'
      ? monthLabel(month)
      : mode === 'week'
        ? weekRangeLabel(
            new Date(localNoon(week[0])),
            new Date(localNoon(week[6])),
            narrow ? Number(today.slice(0, 4)) : undefined,
          )
        : dayLabel(activeDay) + ' ' + month.getFullYear();
  const isBusy = (record) => pending?.has(record.id) || moves?.has(record.id);
  const entryProps = (entry) => ({
    dragEnabled: Boolean(onMoveDate),
    busy: entry.record.kind === 'Task' && isBusy(entry.record),
    unconfirmed: moves?.get(entry.record.id)?.status === 'unknown',
  });
  function selectDay(day) {
    setSelected(day);
    setMoveDraft(null);
  }
  async function moveScheduled(id, day) {
    const record = (records.Task || []).find((item) => item.id === id);
    if (!record || !day || !onMoveDate || isBusy(record)) return 'skipped';
    if (localDate(record.data?.scheduled_at) === day) return 'skipped';
    // The existing journal owns the mutation, projection and exact retry key.
    return onMoveDate(record, day);
  }
  function create(type, day = activeDay, time = null) {
    const intent = calendarCreateDefaults(type, day, time);
    if (!intent) {
      setTimeError('This local time is unavailable. Choose another hour.');
      return;
    }
    setTimeError('');
    selectDay(day);
    setLayers((value) => ({ ...value, [type]: true }));
    onAdd(intent.kind, intent.defaults);
  }
  return (
    <section className="calendar-view" aria-busy={loading || undefined}>
      <div className="planning-toolbar">
        <h2 className="planning-title" aria-live="polite">
          {mode === 'day' ? (
            <>
              <span className="calendar-date-full">{title}</span>
              <span className="calendar-date-short">
                {compactDate.format(month)}
                {month.getFullYear() !== Number(today.slice(0, 4)) && ' ' + month.getFullYear()}
              </span>
            </>
          ) : (
            title
          )}
          {loading && <Spinner className="calendar-title-spinner" label="Loading calendar" />}
        </h2>
        <DateNavigation
          unit={mode}
          currentLabel={mode === 'month' ? 'This month' : mode === 'week' ? 'This week' : 'Today'}
          onPrevious={() => selectDay(navigateCalendar(activeDay, mode, -1))}
          onCurrent={() => selectDay(today)}
          onNext={() => selectDay(navigateCalendar(activeDay, mode, 1))}
        />
      </div>
      <div className={'calendar-controls' + (mode !== 'month' ? ' is-timeline' : '')}>
        <SegmentedControl
          className="calendar-modes"
          label="Calendar period"
          value={mode}
          options={modes}
          onChange={setMode}
        />
        {compactLayers && (
          <PopoverActionMenu
            label="Calendar layers"
            variant="system"
            triggerIcon={Layers}
            actions={layerActions}
            closeOnSelect={false}
          />
        )}
        {!loading && (
          <PageAdd inline label={quickActions[quickLayer]} onClick={() => create(quickLayer)} />
        )}
        {!compactLayers && (
          <div className="calendar-layers" role="group" aria-label="Calendar view">
            {layerActions.map(({ key, label, icon: Glyph, selected, onSelect }) => (
              <button
                type="button"
                key={key}
                className={'calendar-layer calendar-' + key}
                aria-pressed={selected}
                onClick={onSelect}
              >
                <Glyph size={15} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {timeError && (
        <p className="warning" role="alert">
          {timeError}
        </p>
      )}
      {partial.Event && <p className="warning">Only the first 250 events are shown.</p>}
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={({ active }) => setDragging(active.data.current?.record || null)}
        onDragCancel={() => setDragging(null)}
        onDragEnd={({ active, over }) => {
          setDragging(null);
          const day = over?.data.current?.day;
          const record = active.data.current?.record;
          if (record && day) void moveScheduled(record.id, day);
        }}
      >
        <div className={'calendar-workspace calendar-mode-' + mode}>
          {mode === 'month' ? (
            <div className="month-scroll">
              <div className="month-grid">
                {weekdays.map((day) => (
                  <strong key={day}>{day}</strong>
                ))}
                {days.map(({ date, key, outside }) => {
                  const items = byDay.get(key) || [];
                  return (
                    <CalendarDayTarget
                      key={key}
                      day={key}
                      className={
                        'month-day' +
                        (outside ? ' outside' : '') +
                        (key === today ? ' current' : '') +
                        (key === activeDay ? ' selected' : '')
                      }
                    >
                      <button
                        type="button"
                        className="calendar-day-select"
                        aria-label={
                          dayLabel(key) +
                          ', ' +
                          items.length +
                          ' items' +
                          (partial.Event || partial.Task ? ' in loaded records' : '')
                        }
                        aria-current={key === today ? 'date' : undefined}
                        aria-pressed={key === activeDay}
                        onClick={() => selectDay(key)}
                      >
                        <time dateTime={key}>{date.getDate()}</time>
                        <span className="calendar-day-markers" aria-hidden="true">
                          {calendarLayers
                            .filter(([layer]) => items.some((item) => item.type === layer))
                            .map(([layer]) => (
                              <i key={layer} className={'calendar-' + layer} />
                            ))}
                        </span>
                      </button>
                      <div className="calendar-day-entries">
                        {items.slice(0, 3).map((entry) => (
                          <CalendarEntry
                            key={entry.key}
                            entry={entry}
                            onOpen={onOpen}
                            {...entryProps(entry)}
                          />
                        ))}
                        {items.length > 3 && (
                          <button className="calendar-more" onClick={() => selectDay(key)}>
                            +{items.length - 3} more
                          </button>
                        )}
                      </div>
                    </CalendarDayTarget>
                  );
                })}
              </div>
            </div>
          ) : (
            <CalendarTimeline
              days={visibleDays}
              byDay={byDay}
              today={today}
              activeDay={activeDay}
              onSelect={selectDay}
              onOpen={onOpen}
              onCreate={create}
              entryProps={entryProps}
            />
          )}
          <section className="calendar-agenda" aria-label="Selected day">
            <div className="planning-toolbar">
              <h3>{dayLabel(activeDay)}</h3>
              <div className="calendar-agenda-actions">
                <button className="ghost-button" onClick={() => create('events')}>
                  <Plus size={16} aria-hidden="true" /> Event
                </button>
                <button className="ghost-button" onClick={() => create('scheduled')}>
                  <Plus size={16} aria-hidden="true" /> Task
                </button>
                <button className="ghost-button" onClick={() => create('deadlines')}>
                  <Plus size={16} aria-hidden="true" /> Deadline
                </button>
              </div>
            </div>
            {entries.length ? (
              entries.map((entry) => (
                <div key={entry.key}>
                  <div className="calendar-agenda-row">
                    <CalendarEntry
                      entry={entry}
                      onOpen={onOpen}
                      detailed
                      {...entryProps(entry)}
                      dragEnabled={false}
                    />
                    {onMoveDate && entry.type === 'scheduled' && !entry.continuesFromPrevious && (
                      <button
                        className="ghost-button calendar-move-action"
                        type="button"
                        disabled={isBusy(entry.record)}
                        aria-expanded={moveDraft?.id === entry.record.id}
                        aria-label={'Move scheduled task ' + entry.record.title}
                        onClick={() =>
                          setMoveDraft((value) =>
                            value?.id === entry.record.id
                              ? null
                              : { id: entry.record.id, day: activeDay },
                          )
                        }
                      >
                        <CalendarDays size={16} aria-hidden="true" /> Move
                      </button>
                    )}
                  </div>
                  {entry.type === 'scheduled' && moveDraft?.id === entry.record.id && (
                    <form
                      className="calendar-move-form"
                      aria-label={'Move scheduled task ' + entry.record.title}
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const draft = moveDraft;
                        const outcome = await moveScheduled(entry.record.id, draft.day);
                        if (outcome === 'saved' || outcome === 'unknown')
                          setMoveDraft((value) => (value === draft ? null : value));
                      }}
                    >
                      <NativeParameter
                        label="Destination day"
                        icon={CalendarDays}
                        value={moveDraft.day}
                      >
                        <input
                          type="date"
                          aria-label="Destination day"
                          required
                          disabled={isBusy(entry.record)}
                          value={moveDraft.day}
                          onChange={(event) =>
                            setMoveDraft((value) => ({ ...value, day: event.target.value }))
                          }
                        />
                      </NativeParameter>
                      <button type="button" className="cancel" onClick={() => setMoveDraft(null)}>
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="add"
                        disabled={
                          !moveDraft.day || moveDraft.day === activeDay || isBusy(entry.record)
                        }
                      >
                        Move task
                      </button>
                    </form>
                  )}
                </div>
              ))
            ) : (
              <p className="planning-empty">
                {partial.Task || partial.Event
                  ? 'No items in the loaded records.'
                  : 'No items in the selected layers.'}
              </p>
            )}
          </section>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="calendar-entry calendar-drag-overlay" aria-hidden="true">
              {dragging.title}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </section>
  );
}
