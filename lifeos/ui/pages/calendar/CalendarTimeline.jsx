import React, { useLayoutEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarDaySchedule } from './calendar-model.mjs';
import { CalendarEntry } from './CalendarEntry.jsx';
import { CalendarDayTarget } from './CalendarDayTarget.jsx';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

export function CalendarTimeline({
  days,
  byDay,
  today,
  activeDay,
  onSelect,
  onOpen,
  onCreate,
  entryProps,
}) {
  const schedules = days.map((day) => calendarDaySchedule(byDay.get(day) || []));
  const scroller = useRef(null);
  const firstDay = days[0];
  const dayCount = days.length;
  useLayoutEffect(() => {
    // Keep the all-day lane pinned; start at 08:00, with earlier hours
    // reachable by scrolling. Server refreshes do not reset scrolling.
    const node = scroller.current;
    const morning = node?.querySelector('[data-hour="8"]');
    const header = node?.querySelector('.timeline-sticky');
    if (morning && header) node.scrollTop = Math.max(0, morning.offsetTop - header.offsetHeight);
  }, [firstDay, dayCount]);
  return (
    <div
      className="calendar-timeline-scroll"
      ref={scroller}
      tabIndex={0}
      aria-label="Hourly schedule"
    >
      <div
        className={'calendar-timeline' + (days.length === 1 ? ' is-day' : '')}
        style={{ '--calendar-days': days.length }}
      >
        <div className="timeline-sticky">
          <div className="timeline-row timeline-head">
            <span className="timeline-hour-label" />
            {days.map((day) => (
              <CalendarDayTarget key={day} day={day} className="timeline-day-target">
                <button
                  type="button"
                  className={'timeline-day-heading' + (day === today ? ' is-current' : '')}
                  aria-label={dayLabel(day)}
                  aria-pressed={day === activeDay}
                  onClick={() => onSelect(day)}
                >
                  {weekday.format(new Date(day + 'T12:00:00'))}{' '}
                  <time dateTime={day}>{Number(day.slice(-2))}</time>
                </button>
              </CalendarDayTarget>
            ))}
          </div>
          <div className="timeline-row timeline-all-day">
            <span className="timeline-hour-label">All day</span>
            {days.map((day, index) => (
              <div className="timeline-cell" key={day} data-day={day}>
                {schedules[index].allDay.map((entry) => (
                  <CalendarEntry
                    key={entry.key}
                    entry={entry}
                    onOpen={onOpen}
                    timeline
                    {...entryProps(entry)}
                  />
                ))}
                <button
                  type="button"
                  className="timeline-add"
                  aria-label={'Add all-day task on ' + day}
                  onClick={() => onCreate('scheduled', day)}
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
        {Array.from({ length: 24 }, (_, hour) => {
          const time = String(hour).padStart(2, '0') + ':00';
          return (
            <div className="timeline-row" key={hour} data-hour={hour}>
              <span className="timeline-hour-label">{time}</span>
              {days.map((day, index) => (
                <div className="timeline-cell" key={day} data-day={day}>
                  <div className="timeline-lanes">
                    {schedules[index].hours[hour].map((entry) => (
                      <div
                        className={'timeline-block timeline-block-' + entry.type}
                        key={entry.key}
                        data-short={entry.endMinute - entry.startMinute < 40}
                        style={{
                          top: ((entry.startMinute % 60) / 60) * 100 + '%',
                          height:
                            (Math.max(entry.endMinute - entry.startMinute, 20) / 60) * 100 + '%',
                          left: (entry.column / entry.columns) * 100 + '%',
                          width: 100 / entry.columns + '%',
                        }}
                      >
                        <CalendarEntry
                          entry={entry}
                          onOpen={onOpen}
                          timeline
                          {...entryProps(entry)}
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="timeline-add"
                    aria-label={'Add task on ' + day + ' at ' + time}
                    onClick={() => onCreate('scheduled', day, time)}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
