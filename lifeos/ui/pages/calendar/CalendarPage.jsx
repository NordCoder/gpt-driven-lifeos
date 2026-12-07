import React, { useState } from 'react';
import { CalendarDays, Clock, Flag, Plus } from 'lucide-react';
import { localDate } from '../../config.mjs';
import { DateNavigation } from '../../shared/ui/DateNavigation.jsx';
import {
  clockLabel,
  dayLabel,
  localNoon,
  monthAtOffset,
  monthDays,
  monthLabel,
} from '../../shared/lib/planning-dates.mjs';
import { calendarEntries, calendarLayers } from './calendar-model.mjs';

const layerIcons = { events: CalendarDays, deadlines: Flag, scheduled: Clock };
const layerNames = { events: 'Event', deadlines: 'Deadline', scheduled: 'Scheduled' };
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function CalendarEntry({ entry, onOpen, detailed = false }) {
  const Glyph = layerIcons[entry.type];
  return (
    <button
      type="button"
      className={'calendar-entry calendar-' + entry.type}
      title={layerNames[entry.type] + ': ' + entry.record.title}
      onClick={() => onOpen(entry.record.kind, entry.record)}
    >
      <Glyph size={13} aria-hidden="true" />
      <span>{entry.record.title}</span>
      {detailed && <small>{entry.time ? clockLabel(entry.time) : layerNames[entry.type]}</small>}
    </button>
  );
}

export function CalendarPage({ records, onOpen, onAdd, loading = false, partial = {} }) {
  const [offset, setOffset] = useState(0);
  const [layers, setLayers] = useState({ events: true, deadlines: false, scheduled: false });
  const [selected, setSelected] = useState(null);
  const now = new Date();
  const today = localDate(now.toISOString());
  const month = monthAtOffset(now, offset);
  const days = monthDays(month);
  const activeDay =
    selected && days.some((day) => day.key === selected)
      ? selected
      : offset === 0
        ? today
        : localDate(month.toISOString());
  const byDay = calendarEntries(records, layers);
  const entries = byDay.get(activeDay) || [];
  const changeMonth = (next) => {
    setSelected(null);
    setOffset(next);
  };
  const addEvent = () => onAdd('Event', { data: { start: localNoon(activeDay) } });
  const addTask = () => onAdd('Task', { data: { scheduled_at: localNoon(activeDay) } });
  return (
    <section className="calendar-view" aria-busy={loading || undefined}>
      <div className="planning-toolbar">
        <h2 className="planning-title" aria-live="polite">
          {monthLabel(month)}
        </h2>
        <DateNavigation
          unit="month"
          currentLabel="This month"
          onPrevious={() => changeMonth(offset - 1)}
          onCurrent={() => changeMonth(0)}
          onNext={() => changeMonth(offset + 1)}
        />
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
      {loading && (
        <p className="calendar-loading" role="status">
          Loading calendar…
        </p>
      )}
      {(partial.Event || partial.Task) && (
        <p className="warning">Calendar data is partial (250 records per type).</p>
      )}
      <div className="calendar-workspace">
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
        <section className="calendar-agenda" aria-label="Selected day">
          <div className="planning-toolbar">
            <h3>{dayLabel(activeDay)}</h3>
            <div className="calendar-agenda-actions">
              <button className="ghost-button" onClick={addEvent}>
                <Plus size={16} aria-hidden="true" /> Event
              </button>
              <button className="ghost-button" onClick={addTask}>
                <Plus size={16} aria-hidden="true" /> Task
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
