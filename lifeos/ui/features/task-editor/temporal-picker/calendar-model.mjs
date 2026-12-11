import {
  addDays,
  addMonths,
  civilDay,
  makeClock,
  wallInstants,
  weekday,
} from '../../../entities/task/intent/calendar.mjs';

export function isCalendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return civilDay(...value.split('-').map(Number)) === value;
}

export function monthKey(day) {
  return isCalendarDay(day) ? day.slice(0, 7) + '-01' : null;
}

export function shiftMonth(day, offset) {
  const month = monthKey(day);
  return month && Number.isSafeInteger(offset) ? addMonths(month, offset) : null;
}

// Each month owns its dates. Blank cells align the weekdays without duplicating
// adjacent months in a continuous vertical calendar.
export function monthGrid(day, weekStart = 1) {
  const month = monthKey(day);
  if (!month || !Number.isInteger(weekStart) || weekStart < 1 || weekStart > 7) return null;
  const [year, number] = month.split('-').map(Number);
  const cells = Array((weekday(month) - weekStart + 7) % 7).fill(null);
  for (let index = 1; index <= 31; index++) {
    const key = civilDay(year, number, index);
    if (!key) break;
    cells.push(key);
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return { month, weeks };
}

// Next week always starts in the following calendar week, even on Monday.
export function calendarShortcuts(reference) {
  const clock = makeClock(reference);
  const today = clock.day;
  const daysUntilNextWeek = 7 - ((weekday(today) - clock.weekStart + 7) % 7);
  const validDay = (day) => (isCalendarDay(day) ? day : null);
  return {
    today,
    tomorrow: validDay(addDays(today, 1)),
    nextWeek: validDay(addDays(today, daysUntilNextWeek)),
    noDate: '',
  };
}

// Empty day clears the schedule. Omitted time preserves the prior wall time;
// an explicit empty time makes the selected day date-only. Return null for an
// unavailable wall time, rather than normalizing it across a DST gap.
export function scheduleOnDay(day, previous, reference, time) {
  if (day === '') return { at: '', hasTime: false };
  if (!isCalendarDay(day)) return null;
  const clock = makeClock(reference);
  const instant = new Date(previous?.at || NaN);
  const local = Number.isFinite(+instant) ? clock.local(instant) : null;
  const preserveTime = time === undefined;
  const hasTime = preserveTime ? Boolean(local && previous.hasTime) : Boolean(time);
  if (preserveTime && local?.day === day) return { at: previous.at, hasTime };
  const wallTime = hasTime ? (preserveTime ? local.time : time) : '12:00';
  if (typeof wallTime !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(wallTime)) return null;
  const at = wallInstants(day, wallTime, clock)[0];
  if (!at) return null;
  if (preserveTime && hasTime) {
    const remainder = ((+instant % 60_000) + 60_000) % 60_000;
    const moved = new Date(Date.parse(at) + remainder);
    const actual = clock.local(moved);
    if (actual.day !== day || actual.time !== wallTime) return null;
    return { at: moved.toISOString(), hasTime: true };
  }
  return { at, hasTime };
}
