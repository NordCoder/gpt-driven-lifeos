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
    if (!layers.scheduled) continue;
    const {
      scheduled_at: start,
      scheduled_has_time,
      estimate_minutes: minutes,
    } = record.data || {};
    const day = localDate(start);
    if (!day) continue;
    if (!scheduled_has_time || !Number.isInteger(minutes) || minutes <= 0) {
      add(day, 'scheduled', record, scheduled_has_time === true ? start : null);
      continue;
    }
    const end = new Date(Date.parse(start) + minutes * 60_000).toISOString();
    const interval = { data: { start, end } };
    const lastDay = localDate(end);
    for (const date of visibleDays || [day]) {
      if (date < day || date > lastDay) continue;
      const segment = eventDaySegment(interval, date);
      if (!segment) continue;
      // A partial continuation occupies the morning, not the all-day lane.
      const time =
        segment.time || (segment.end ? new Date(date + 'T00:00:00').toISOString() : null);
      add(date, 'scheduled', record, time, { ...segment, time });
    }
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

function wallMinutes(date) {
  return date.getHours() * 60 + date.getMinutes();
}

// Project real instants onto the local calendar. Minimum hit areas participate
// in collision detection but never change the actual times in labels or storage.
function timedBlock(entry) {
  const start = wallMinutes(new Date(entry.time));
  let end = start + 30;
  if (entry.continuesIntoNext || (entry.end && localDate(entry.end) !== entry.day)) end = 1440;
  else if (entry.end) {
    end = wallMinutes(new Date(entry.end));
    if (end <= start) end = start + (Date.parse(entry.end) - Date.parse(entry.time)) / 60000;
  }
  return { ...entry, startMinute: start, endMinute: Math.min(1440, end), column: 0, columns: 1 };
}

export function calendarDaySchedule(entries) {
  const allDay = [];
  const timed = [];
  const hours = Array.from({ length: 24 }, () => []);
  for (const entry of entries) {
    if (entry.time && Number.isFinite(Date.parse(entry.time))) timed.push(timedBlock(entry));
    else allDay.push(entry);
  }
  timed.sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute);
  const occupiedUntil = [];
  let groupStart = 0,
    groupEnd = 0;
  function finishGroup(index) {
    for (let i = groupStart; i < index; i++) timed[i].columns = occupiedUntil.length;
    occupiedUntil.length = 0;
    groupStart = index;
  }
  timed.forEach((block, index) => {
    if (block.startMinute >= groupEnd) finishGroup(index);
    const free = occupiedUntil.findIndex((end) => end <= block.startMinute);
    block.column = free < 0 ? occupiedUntil.length : free;
    const visualEnd = Math.max(block.endMinute, block.startMinute + 20);
    occupiedUntil[block.column] = visualEnd;
    groupEnd = Math.max(groupEnd, visualEnd);
    hours[Math.floor(block.startMinute / 60)].push(block);
  });
  finishGroup(timed.length);
  return { allDay, hours };
}
