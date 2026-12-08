import { localDate } from '../../config.mjs';

const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' });
const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export const monthLabel = (date) =>
  date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export function weekRangeLabel(first, last) {
  const sameYear = first.getFullYear() === last.getFullYear();
  const sameMonth = sameYear && first.getMonth() === last.getMonth();
  const end = sameMonth ? String(last.getDate()) : `${last.getDate()} ${shortMonth.format(last)}`;
  const start = sameMonth
    ? String(first.getDate())
    : `${shortDay.format(first)}${sameYear ? '' : ' ' + first.getFullYear()}`;
  return sameMonth
    ? `${start}–${end} ${shortMonth.format(last)} ${last.getFullYear()}`
    : `${start} – ${end} ${last.getFullYear()}`;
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
