import { localDate } from '../../config.mjs';
import { isOpenTask } from '../../entities/task/status.mjs';
import { eventDaySegment, localNoon, scheduleAtTime } from '../../shared/lib/planning-dates.mjs';

export const calendarLayers = [
  ['events', 'Events'],
  ['deadlines', 'Deadlines'],
  ['scheduled', 'Scheduled'],
];

export function shiftCalendarDay(day, count) {
  const date = new Date(localNoon(day));
  date.setDate(date.getDate() + count);
  return localDate(date.toISOString());
}

export function calendarWeek(day) {
  const date = new Date(localNoon(day));
  const first = shiftCalendarDay(day, -((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => shiftCalendarDay(first, index));
}

export function navigateCalendar(day, mode, direction) {
  if (mode === 'month') {
    const date = new Date(localNoon(day));
    return localDate(
      new Date(date.getFullYear(), date.getMonth() + direction, 1, 12).toISOString(),
    );
  }
  return shiftCalendarDay(day, direction * (mode === 'week' ? 7 : 1));
}

export function calendarCreateDefaults(type, day, time = null) {
  if (type === 'deadlines') return { kind: 'Task', defaults: { data: { due_date: day } } };
  const at = time === null ? localNoon(day) : scheduleAtTime(day, time);
  if (!at) return null;
  if (type === 'events') return { kind: 'Event', defaults: { data: { start: at } } };
  return {
    kind: 'Task',
    defaults: { data: { scheduled_at: at, scheduled_has_time: time !== null } },
  };
}

export function calendarEntries(records, layers, visibleDays = null) {
  const byDay = new Map();
  const add = (day, type, record, time = null, segment = {}) => {
    if (!day) return;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ day, type, record, time, ...segment, key: type + ':' + record.id });
  };
  if (layers.events) {
    for (const record of records.Event || []) {
      // Only expand the visible grid, never an arbitrarily long imported event.
      const days = visibleDays || [localDate(record.data?.start)];
      for (const day of days) {
        const segment = day && eventDaySegment(record, day);
        if (segment) add(day, 'events', record, segment.time, segment);
      }
    }
  }
  for (const record of records.Task || []) {
    if (!isOpenTask(record)) continue;
    if (layers.deadlines) add(record.data?.due_date, 'deadlines', record);
    if (layers.scheduled)
      add(
        localDate(record.data?.scheduled_at),
        'scheduled',
        record,
        record.data?.scheduled_has_time === true ? record.data?.scheduled_at : null,
      );
  }
  for (const entries of byDay.values()) {
    entries.sort(
      (a, b) =>
        (a.time ? Date.parse(a.time) : Infinity) - (b.time ? Date.parse(b.time) : Infinity) ||
        a.record.title.localeCompare(b.record.title) ||
        a.type.localeCompare(b.type),
    );
  }
  return byDay;
}

// Hour buckets use local wall-clock time, not UTC or an assumed 24-hour duration.
// Each bucket can grow to fit overlapping entries without hiding their titles.
export function calendarDaySchedule(entries) {
  const allDay = [];
  const hours = Array.from({ length: 24 }, () => []);
  for (const entry of entries) {
    const date = entry.time ? new Date(entry.time) : null;
    if (date && Number.isFinite(+date)) hours[date.getHours()].push(entry);
    else allDay.push(entry);
  }
  return { allDay, hours };
}
