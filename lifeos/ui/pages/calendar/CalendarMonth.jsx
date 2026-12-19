import React, { useLayoutEffect, useRef } from 'react';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarKeyDay } from '../../shared/ui/calendar-keys.mjs';
import { focusWithInset } from '../../shared/ui/focusWithInset.mjs';
import { CalendarDayTarget } from './CalendarDayTarget.jsx';
import { CalendarEntry } from './CalendarEntry.jsx';
import { calendarLayers } from './calendar-model.mjs';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CalendarMonth({
  days,
  byDay,
  today,
  activeDay,
  selectDay,
  onOpen,
  partial,
  entryProps,
}) {
  const selected = useRef(null);
  const focusDay = useRef(null);

  // The target may be in a different month. Only a keyboard move should
  // follow it there, never a click on the toolbar or an external date change.
  useLayoutEffect(() => {
    if (focusDay.current === activeDay && selected.current) focusWithInset(selected.current);
    focusDay.current = null;
  }, [activeDay]);

  function move(event, day) {
    const next = calendarKeyDay(event, day);
    if (!next) return;
    event.preventDefault();
    if (next === activeDay) {
      focusWithInset(selected.current);
      return;
    }
    focusDay.current = next;
    selectDay(next);
  }
  return (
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
                ref={key === activeDay ? selected : undefined}
                tabIndex={key === activeDay ? 0 : -1}
                onKeyDown={(event) => move(event, key)}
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
                  <button
                    className="calendar-more"
                    ref={key === activeDay ? selected : undefined}
                    tabIndex={key === activeDay ? 0 : -1}
                    onKeyDown={(event) => move(event, key)}
                    onClick={() => selectDay(key)}
                  >
                    +{items.length - 3} more
                  </button>
                )}
              </div>
            </CalendarDayTarget>
          );
        })}
      </div>
    </div>
  );
}
