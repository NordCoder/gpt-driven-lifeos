import React, { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarDaySchedule } from './calendar-model.mjs';
import { CalendarEntry } from './CalendarEntry.jsx';

export function CalendarTimeline({ days, byDay, today, activeDay, onSelect, onOpen, onCreate }) {
  const schedules = days.map((day) => calendarDaySchedule(byDay.get(day) || []));
  const scroller = useRef(null);
  const firstDay = days[0];
  const dayCount = days.length;
  useEffect(() => {
    // All-day entries remain at the start; all 24 hours are reachable.
    // Do not jump the user's scroll position on a server refresh.
    if (scroller.current) scroller.current.scrollTop = 0;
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
        <div className="timeline-row timeline-head">
          <span className="timeline-hour-label" />
          {days.map((day) => (
            <button
              type="button"
              className={'timeline-day-heading' + (day === today ? ' is-current' : '')}
              key={day}
              aria-pressed={day === activeDay}
              onClick={() => onSelect(day)}
            >
              {dayLabel(day)}
            </button>
          ))}
        </div>
        <div className="timeline-row timeline-all-day">
          <span className="timeline-hour-label">All day</span>
          {days.map((day, index) => (
            <div className="timeline-cell" key={day} data-day={day}>
              {schedules[index].allDay.map((entry) => (
                <CalendarEntry key={entry.key} entry={entry} onOpen={onOpen} timeline />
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
        {Array.from({ length: 24 }, (_, hour) => {
          const time = String(hour).padStart(2, '0') + ':00';
          return (
            <div className="timeline-row" key={hour} data-hour={hour}>
              <span className="timeline-hour-label">{time}</span>
              {days.map((day, index) => (
                <div className="timeline-cell" key={day} data-day={day}>
                  {schedules[index].hours[hour].map((entry) => (
                    <CalendarEntry key={entry.key} entry={entry} onOpen={onOpen} timeline />
                  ))}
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
