import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { localDate } from '../../config.mjs';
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

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const modes = ['month', 'week', 'day'];

export function CalendarPage({
  records,
  onOpen,
  onAdd,
  loading = false,
  partial = {},
  query = '',
}) {
  const today = localDate(new Date().toISOString());
  const [mode, setMode] = useState('month');
  const [layers, setLayers] = useState({ events: true, deadlines: false, scheduled: false });
  const [activeDay, setSelected] = useState(today);
  const [timeError, setTimeError] = useState('');
  const month = new Date(localNoon(activeDay));
  const days = monthDays(month);
  const week = calendarWeek(activeDay);
  const visibleDays = mode === 'week' ? week : [activeDay];
  const byDay = calendarEntries(
    {
      Task: (records.Task || []).filter((row) => matchesRecord(row, query)),
      Event: (records.Event || []).filter((row) => matchesRecord(row, query)),
    },
    layers,
  );
  const entries = byDay.get(activeDay) || [];
  const title =
    mode === 'month'
      ? monthLabel(month)
      : mode === 'week'
        ? weekRangeLabel(new Date(localNoon(week[0])), new Date(localNoon(week[6])))
        : dayLabel(activeDay) + ' ' + month.getFullYear();
  function create(type, day = activeDay, time = null) {
    const intent = calendarCreateDefaults(type, day, time);
    if (!intent) {
      setTimeError('This local time is unavailable. Choose another hour.');
      return;
    }
    setTimeError('');
    setSelected(day);
    setLayers((value) => ({ ...value, [type]: true }));
    onAdd(intent.kind, intent.defaults);
  }
  return (
    <section className="calendar-view" aria-busy={loading || undefined}>
      <div className="planning-toolbar">
        <h2 className="planning-title" aria-live="polite">
          {title}
        </h2>
        <DateNavigation
          unit={mode}
          currentLabel={mode === 'month' ? 'This month' : mode === 'week' ? 'This week' : 'Today'}
          onPrevious={() => setSelected(navigateCalendar(activeDay, mode, -1))}
          onCurrent={() => setSelected(today)}
          onNext={() => setSelected(navigateCalendar(activeDay, mode, 1))}
        />
      </div>
      <div className="calendar-controls">
        <div className="calendar-modes" role="group" aria-label="Calendar period">
          {modes.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={mode === item}
              onClick={() => setMode(item)}
            >
              {item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>
        <div className="calendar-layers" role="group" aria-label="Calendar view">
          {calendarLayers.map(([key, label]) => {
            const Glyph = layerIcons[key];
            return (
              <button
                type="button"
                key={key}
                className={'calendar-layer calendar-' + key}
                aria-pressed={layers[key]}
                onClick={() => setLayers((value) => ({ ...value, [key]: !value[key] }))}
              >
                <Glyph size={15} aria-hidden="true" /> {label}
              </button>
            );
          })}
        </div>
      </div>
      {timeError && (
        <p className="warning" role="alert">
          {timeError}
        </p>
      )}
      {loading && (
        <p className="calendar-loading" role="status">
          Loading calendar…
        </p>
      )}
      {(partial.Event || partial.Task) && (
        <p className="warning">Calendar data is partial (250 records per type).</p>
      )}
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
                  <div
                    key={key}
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
                      aria-label={dayLabel(key) + ', ' + items.length + ' items'}
                      aria-current={key === today ? 'date' : undefined}
                      aria-pressed={key === activeDay}
                      onClick={() => setSelected(key)}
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
                        <CalendarEntry key={entry.key} entry={entry} onOpen={onOpen} />
                      ))}
                      {items.length > 3 && (
                        <button className="calendar-more" onClick={() => setSelected(key)}>
                          +{items.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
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
            onSelect={setSelected}
            onOpen={onOpen}
            onCreate={create}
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
              <CalendarEntry key={entry.key} entry={entry} onOpen={onOpen} detailed />
            ))
          ) : (
            <p className="planning-empty">No items in the selected layers.</p>
          )}
        </section>
      </div>
    </section>
  );
}
