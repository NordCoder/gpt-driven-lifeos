import React, { useLayoutEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useMinuteOfDay } from '../../shared/lib/local-clock.mjs';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarDaySchedule } from './calendar-model.mjs';
import { CalendarEntry } from './CalendarEntry.jsx';
import { CalendarDayTarget } from './CalendarDayTarget.jsx';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

function CurrentTimeLine() {
  const minute = useMinuteOfDay();
  return (
    <div className="timeline-now" aria-hidden="true" style={{ top: (minute / 60) * 100 + '%' }} />
  );
}

function pinnedHeight(header) {
  return header.offsetHeight || header.querySelector('.timeline-head').offsetHeight;
}

function timelineColumns(schedules) {
  const single = schedules.length === 1;
  // Only busy days need extra width. Keep neighboring columns compact.
  const widths = schedules.map(({ allDay, hours }) => {
    let count = 1;
    for (const entries of hours) {
      for (const entry of entries) count = Math.max(count, entry.columns);
    }
    if (single) return count < 3 ? 0 : count * 78 + 24;
    if (count > 1) return count * 110 + 24;
    // Allow room for the add target and one legible title in a single lane.
    return allDay.length ? 164 : 118;
  });
  return {
    '--calendar-columns': widths.map((width) => 'minmax(' + width + 'px, 1fr)').join(' '),
    '--calendar-week-width': widths.reduce((total, width) => total + width, 0) + 'px',
  };
}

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
  const columns = timelineColumns(schedules);
  const columnLayout = columns?.['--calendar-columns'];
  const [cursor, setCursor] = useState(null);
  const focusSlot =
    cursor?.origin === activeDay && days.includes(cursor.day)
      ? cursor
      : { day: activeDay, hour: 9 };

  function navigateSlot(event, hour, index) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = {
      ArrowLeft: [hour, index - 1],
      ArrowRight: [hour, index + 1],
      ArrowUp: [hour - 1, index],
      ArrowDown: [hour + 1, index],
      Home: [0, index],
      End: [23, index],
    }[event.key];
    if (!target) return;
    event.preventDefault();
    const [nextHour, nextIndex] = target;
    if (nextHour < 0 || nextHour > 23 || !days[nextIndex]) return;
    scroller.current
      .querySelector(`[data-hour="${nextHour}"] [data-day="${days[nextIndex]}"] .timeline-add`)
      ?.focus();
  }

  const firstDay = days[0];
  const dayCount = days.length;
  useLayoutEffect(() => {
    // Keep the all-day lane pinned; start at 08:00, with earlier hours
    // reachable by scrolling. Server refreshes do not reset scrolling.
    const node = scroller.current;
    const morning = node?.querySelector('[data-hour="8"]');
    const header = node?.querySelector('.timeline-sticky');
    if (morning && header) node.scrollTop = Math.max(0, morning.offsetTop - pinnedHeight(header));
  }, [firstDay, dayCount]);
  useLayoutEffect(() => {
    const node = scroller.current;
    const header = node.querySelector('.timeline-sticky');
    const syncBounds = () => {
      node.style.scrollPaddingTop = pinnedHeight(header) + 'px';
      // Account for wrapped dates, the safe area and the actual toolbar height.
      const start = node.getBoundingClientRect().top + window.scrollY;
      node.style.setProperty('--timeline-start', Math.ceil(start) + 'px');
    };
    syncBounds();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncBounds);
    observer?.observe(header);
    observer?.observe(header.querySelector('.timeline-head'));
    for (const toolbar of node
      .closest('.calendar-view')
      .querySelectorAll(':scope > .planning-toolbar, :scope > .calendar-controls')) {
      observer?.observe(toolbar);
    }
    window.addEventListener('resize', syncBounds);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncBounds);
    };
  }, []);

  useLayoutEffect(() => {
    if (dayCount === 1) return;
    const node = scroller.current;
    const selected = node.querySelector('.timeline-day-heading[aria-pressed="true"]');
    if (!selected) return;
    const reveal = () => {
      const area = node.getBoundingClientRect();
      const bounds = selected.getBoundingClientRect();
      const axis = node.querySelector('.timeline-hour-label').offsetWidth;
      const left = area.left + node.clientLeft + axis;
      const right = area.left + node.clientLeft + node.clientWidth;
      if (bounds.left < left || bounds.right > right) {
        node.scrollLeft += bounds.left - left - Math.max(0, (right - left - bounds.width) / 2);
      }
    };
    reveal();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reveal);
    observer?.observe(node);
    return () => observer?.disconnect();
  }, [activeDay, dayCount, columnLayout]);

  return (
    <div
      className="calendar-timeline-scroll"
      ref={scroller}
      tabIndex={0}
      aria-label="Hourly schedule"
    >
      <div className={'calendar-timeline' + (days.length === 1 ? ' is-day' : '')} style={columns}>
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
                  {day === today && hour === 0 && <CurrentTimeLine />}
                  <div className="timeline-lanes">
                    {schedules[index].hours[hour].map((entry) => (
                      <div
                        className={'timeline-block timeline-block-' + entry.type}
                        key={entry.key}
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
                    tabIndex={day === focusSlot.day && hour === focusSlot.hour ? 0 : -1}
                    onFocus={() => setCursor({ day, hour, origin: activeDay })}
                    onKeyDown={(event) => navigateSlot(event, hour, index)}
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
