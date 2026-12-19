import { localDate } from '../../config.mjs';

const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' });
const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export const monthLabel = (date) =>
  date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export function weekRangeLabel(first, last, implicitYear) {
  return weekRangeParts(first, last, implicitYear).join('');
}

export function weekRangeParts(first, last, implicitYear) {
  const sameYear = first.getFullYear() === last.getFullYear();
  const sameMonth = sameYear && first.getMonth() === last.getMonth();
  const end = sameMonth ? String(last.getDate()) : `${last.getDate()} ${shortMonth.format(last)}`;
  const start = sameMonth
    ? String(first.getDate())
    : `${shortDay.format(first)}${sameYear ? '' : ' ' + first.getFullYear()}`;
  const year = sameYear && last.getFullYear() === implicitYear ? '' : ' ' + last.getFullYear();
  return sameMonth
    ? [`${start}–${end} ${shortMonth.format(last)}${year}`]
    : [start, ' – ', end + year];
}

export function monthAtOffset(now, offset) {
  return new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
}

export function monthDays(month) {
  const start = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  start.setDate(1 - ((start.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      date,
      key: localDate(date.toISOString()),
      outside: date.getMonth() !== month.getMonth(),
    };
  });
}

export const localNoon = (key) => new Date(key + 'T12:00:00').toISOString();

export const dayLabel = (key) =>
  new Date(key + 'T12:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

export const clockLabel = (value) =>
  new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function shortDateLabel(key) {
  return shortDay.format(new Date(key + 'T12:00:00'));
}

// The transport orders records by ID. Compare instants (including their UTC offsets)
// before grouping by local day, keeping undated legacy rows visible at the end.
export function historyDays(records, timestampOf) {
  const entries = records.map((record) => {
    const value = timestampOf(record);
    const time = Date.parse(value);
    return Number.isFinite(time)
      ? { record, time, day: localDate(value) }
      : { record, time: -Infinity, day: '' };
  });
  const days = new Map();
  for (const { record, day } of entries.sort((a, b) => b.time - a.time)) {
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(record);
  }
  return [...days];
}

export function historyDateLabel(date, today) {
  if (date === today) return 'Today';
  if (!date) return '';
  const year = date.slice(0, 4);
  return shortDateLabel(date) + (year === today.slice(0, 4) ? '' : ' ' + year);
}

/** Set a planned local day, retaining the local wall-clock time if one exists. */
export function scheduleAtDay(key, existing = '') {
  if (!key) return '';
  const next = new Date(key + 'T12:00:00');
  const previous = new Date(existing);
  if (existing && Number.isFinite(+previous)) {
    next.setHours(
      previous.getHours(),
      previous.getMinutes(),
      previous.getSeconds(),
      previous.getMilliseconds(),
    );
  }
  return next.toISOString();
}

/** Explicit local clock time. Reject normalized dates and DST gaps. */
export function scheduleAtTime(day, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const date = new Date(day + 'T' + time + ':00');
  if (!Number.isFinite(+date) || localDate(date.toISOString()) !== day || clockLabel(date) !== time)
    return null;
  return date.toISOString();
}

export function endAfterMinutes(start, minutes) {
  if (!start || !Number.isInteger(minutes) || minutes < 1) return null;
  const end = new Date(Date.parse(start) + minutes * 60_000);
  return Number.isFinite(+end) ? end.toISOString() : null;
}

// A clock at or before the start belongs to the following local day. Compare
// wall times first, then count elapsed minutes so DST and midnight work together.
export function minutesToEndTime(start, clock) {
  if (!start || !Number.isFinite(Date.parse(start))) return null;
  const day = new Date(localNoon(localDate(start)));
  if (clock <= clockLabel(start)) day.setDate(day.getDate() + 1);
  const end = scheduleAtTime(localDate(day.toISOString()), clock);
  if (!end) return null;
  const minutes = Date.parse(end) / 60_000 - Math.floor(Date.parse(start) / 60_000);
  return minutes > 0 ? minutes : null;
}

// Moves must not silently normalize a nonexistent local wall time during DST.
export function checkedScheduleAtDay(day, existing = '') {
  if (!day) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const noon = new Date(day + 'T12:00:00');
  if (!Number.isFinite(+noon) || localDate(noon.toISOString()) !== day) return null;
  const previous = new Date(existing);
  if (!existing || !Number.isFinite(+previous)) return noon.toISOString();
  const next = new Date(scheduleAtDay(day, existing));
  if (
    localDate(next.toISOString()) !== day ||
    next.getHours() !== previous.getHours() ||
    next.getMinutes() !== previous.getMinutes() ||
    next.getSeconds() !== previous.getSeconds()
  )
    return null;
  return next.toISOString();
}

// An end instant belongs to the preceding day when it falls exactly at midnight.
export function eventDaySegment(record, day) {
  if (record.archived_at || !record.data?.start) return null;
  const start = Date.parse(record.data.start);
  const end = Date.parse(record.data.end);
  const from = new Date(day + 'T00:00:00');
  const until = new Date(from);
  until.setDate(until.getDate() + 1);
  until.setHours(0, 0, 0, 0);
  if (!Number.isFinite(start) || !Number.isFinite(+from) || start >= +until) return null;
  const spans = Number.isFinite(end) && end > start;
  if (start < +from && (!spans || end <= +from)) return null;
  return {
    time: start < +from ? null : record.data.start,
    continuesFromPrevious: start < +from,
    continuesIntoNext: spans && end > +until,
    end: spans && end <= +until ? record.data.end : null,
  };
}

// Keep invalid wall-clock input as an editable draft, not a normalized instant.
export function datetimeInputValue(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isFinite(+date) ? localDate(value) + 'T' + clockLabel(value) : '';
}

export function parseDatetimeInput(value) {
  if (!value) return null;
  const [day, time] = value.split('T');
  return scheduleAtTime(day || '', time || '') || value;
}

export function isInvalidDatetimeDraft(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
}
