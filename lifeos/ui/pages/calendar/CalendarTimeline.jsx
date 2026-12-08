import React, { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarDaySchedule } from './calendar-model.mjs';
import { CalendarEntry } from './CalendarEntry.jsx';

export function CalendarTimeline({ days, byDay, today, activeDay, onSelect, onOpen, onCreate }) {
  const schedules = days.map((day) => calendarDaySchedule(byDay.get(day) || []));
  const scroller = useRef(null);
  useEffect(() => {
    // Start near the earliest planned item or the beginning of a normal workday.
    const first = schedules.reduce((hour, schedule) => {
      const index = schedule.hours.findIndex((entries) => entries.length);
      return index < 0 ? hour : Math.min(hour, index);
    }, 8);
    const node = scroller.current;
    const target = node?.querySelector('[data-hour="' + first + '"]');
    if (target) node.scrollTop = Math.max(0, target.offsetTop - node.offsetTop - 84);
    // Scroll only on a change of displayed date range, not on server refresh.
  }, [days[0], days.length]);
  return (
    <div className="calendar-timeline-scroll" ref={scroller} tabIndex={0} aria-label="Hourly schedule">
      <div className={'calendar-timeline' + (days.length === 1 ? ' is-day' : '')}
        style={{ '--calendar-days': days.length }}>
        <div className="timeline-row timeline-head">
          <span className="timeline-hour-label" />
          {days.map((day) => (
            <button type="button" className={'timeline-day-heading' + (day === today ? ' is-current' : '')}
              key={day} aria-pressed={day === activeDay} onClick={() => onSelect(day)}>
              {dayLabel(day)}
            </button>
          ))}
        </div>
        <div className="timeline-row timeline-all-day">
          <span className="timeline-hour-label">All day</span>
          {days.map((day, index) => (
            <div className="timeline-cell" key={day} data-day={day}>
              {schedules[index].allDay.map((entry) => <CalendarEntry key={entry.key} entry={entry} onOpen={onOpen} timeline />)}
              <button type="button" className="timeline-add" aria-label={'Add all-day task on ' + day}
                onClick={() => onCreate('scheduled', day)}><Plus size={14} aria-hidden="true" /></button>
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
                  {schedules[index].hours[hour].map((entry) => <CalendarEntry key={entry.key} entry={entry} onOpen={onOpen} timeline />)}
                  <button type="button" className="timeline-add" aria-label={'Add task on ' + day + ' at ' + time}
                    onClick={() => onCreate('scheduled', day, time)}><Plus size={14} aria-hidden="true" /></button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
