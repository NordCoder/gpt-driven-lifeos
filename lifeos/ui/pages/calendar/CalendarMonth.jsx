import React, { useLayoutEffect, useRef } from 'react';
import { usePeriodSwipe } from '../../shared/ui/usePeriodSwipe.mjs';
import { dayLabel, localNoon, monthDays } from '../../shared/lib/planning-dates.mjs';
import { calendarKeyDay } from '../../shared/ui/calendar-keys.mjs';
import { focusWithInset } from '../../shared/ui/focusWithInset.mjs';
import { CalendarDayTarget } from './CalendarDayTarget.jsx';
import { CalendarEntry } from './CalendarEntry.jsx';
import { calendarLayers, navigateCalendar } from './calendar-model.mjs';

const MONTH_ENTRY_LIMIT = 3;
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function dayClass(key, outside, today, activeDay) {
  return (
    'month-day' +
    (outside ? ' outside' : '') +
    (key === today ? ' current' : '') +
    (key === activeDay ? ' selected' : '')
  );
}

function DayFace({ date, day, items }) {
  return (
    <>
      <time dateTime={day}>{date.getDate()}</time>
      <span className="calendar-day-markers" aria-hidden="true">
        {calendarLayers
          .filter(([layer]) => items.some((item) => item.type === layer))
          .map(([layer]) => (
            <i key={layer} className={'calendar-' + layer} />
          ))}
      </span>
    </>
  );
}

// Compute the two adjacent months only once a horizontal drag has locked.
// Share their markers with the live grid, without duplicating interactive days.
function MonthPreviews({ activeDay, today, entriesFor }) {
  const neighbors = [-1, 1].map((direction) => {
    const target = navigateCalendar(activeDay, 'month', direction);
    return {
      side: direction < 0 ? 'previous' : 'next',
      target,
      days: monthDays(new Date(localNoon(target))),
    };
  });
  const byDay = entriesFor(neighbors.flatMap(({ days }) => days.map(({ key }) => key)));
  return neighbors.map(({ side, target, days }) => (
    <div key={side} className={'month-slide-preview is-' + side} aria-hidden="true" inert>
      {days.map(({ key, outside, date }) => (
        <div key={key} className={dayClass(key, outside, today, target)}>
          <div className="calendar-day-select">
            <DayFace date={date} day={key} items={byDay.get(key) || []} />
          </div>
        </div>
      ))}
    </div>
  ));
}

export function CalendarMonth({
  entriesFor,
  narrow,
  dragging,
  days,
  byDay,
  today,
  activeDay,
  selectDay,
  showAgenda,
  onOpen,
  partial,
  entryProps,
}) {
  const root = useRef(null);
  const { previewing, handlers } = usePeriodSwipe(root, {
    unit: 'month',
    identity: activeDay,
    blocked: !narrow,
    dragging,
    canStart: (event) => !event.target.closest('.calendar-day-entries'),
    onPrevious: () => selectDay(navigateCalendar(activeDay, 'month', -1)),
    onNext: () => selectDay(navigateCalendar(activeDay, 'month', 1)),
  });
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
    <div ref={root} className="month-scroll">
      <div className="month-grid">
        {weekdays.map((day) => (
          <strong key={day}>{day}</strong>
        ))}
        <div className="month-slide-viewport" {...handlers}>
          <div className="month-slide-current">
            {days.map(({ date, key, outside }) => {
              const items = byDay.get(key) || [];
              return (
                <CalendarDayTarget
                  key={key}
                  day={key}
                  className={dayClass(key, outside, today, activeDay)}
                >
                  <button
                    type="button"
                    className="calendar-day-select"
                    aria-label={
                      dayLabel(key) +
                      ', ' +
                      items.length +
                      (items.length === 1 ? ' item' : ' items') +
                      (partial.Event || partial.Task ? ' in loaded records' : '')
                    }
                    aria-current={key === today ? 'date' : undefined}
                    aria-pressed={key === activeDay}
                    ref={key === activeDay ? selected : undefined}
                    tabIndex={key === activeDay ? 0 : -1}
                    onKeyDown={(event) => move(event, key)}
                    onClick={() => selectDay(key)}
                  >
                    <DayFace date={date} day={key} items={items} />
                  </button>
                  {!narrow && (
                    <div className="calendar-day-entries">
                      {items.slice(0, MONTH_ENTRY_LIMIT).map((entry) => (
                        <CalendarEntry
                          key={entry.key}
                          entry={entry}
                          onOpen={onOpen}
                          {...entryProps(entry)}
                        />
                      ))}
                      {items.length > MONTH_ENTRY_LIMIT && (
                        <button
                          className="calendar-more"
                          type="button"
                          aria-label={'Show all ' + items.length + ' items for ' + dayLabel(key)}
                          onClick={(event) =>
                            showAgenda(key, event.currentTarget, MONTH_ENTRY_LIMIT)
                          }
                        >
                          +{items.length - MONTH_ENTRY_LIMIT} more
                        </button>
                      )}
                    </div>
                  )}
                </CalendarDayTarget>
              );
            })}
          </div>
          {previewing && (
            <MonthPreviews activeDay={activeDay} today={today} entriesFor={entriesFor} />
          )}
        </div>
      </div>
    </div>
  );
}
