// Recurrence v1 is a validated domain value, independent of React and storage.
// Calendar units use civil dates in the captured IANA zone; elapsed units use instants.
import {
  addDays,
  addMonths,
  civilDay,
  makeClock,
  wallInstants,
  weekday,
} from '../ui/entities/task/intent/calendar.mjs';

const DAY = 86_400_000;
const MINUTE = 60_000;
const units = ['minute', 'hour', 'day', 'week', 'month', 'year'];
const allowed = new Set([
  'version', 'unit', 'interval', 'basis', 'anchor', 'zone', 'time',
  'start', 'until', 'weekdays', 'monthDays', 'weekdayOrdinal', 'businessOrdinal',
  'anchorInstant', 'annualDates', 'lastMonthDay',
]);
const validDay = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  return civilDay(...value.split('-').map(Number)) === value;
};
const validTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value);
const validInstant = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) &&
  validDay(value.slice(0, 10)) &&
  Number.isFinite(Date.parse(value));
const plainObject = (value) =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const ascending = (items, max) =>
  Array.isArray(items) &&
  items.length > 0 &&
  items.every((value, i) => Number.isInteger(value) && value >= 1 && value <= max &&
    (i === 0 || value > items[i - 1]));
const elapsed = (rule) => rule.unit === 'minute' || rule.unit === 'hour';

export function validateRecurrence(rule) {
  if (!plainObject(rule) || Object.keys(rule).some((key) => !allowed.has(key))) return false;
  if (rule.version !== 1 || !units.includes(rule.unit) ||
      !Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 10_000 ||
      !['scheduled', 'completion'].includes(rule.basis) || !validDay(rule.anchor) ||
      !(rule.time === null || validTime(rule.time)) || typeof rule.zone !== 'string' ||
      !rule.zone || rule.zone.length > 100) return false;
  try {
    makeClock({ now: '2026-01-01T00:00:00Z', zone: rule.zone });
  } catch {
    return false;
  }
  if (rule.start !== undefined && (!validDay(rule.start) || rule.start !== rule.anchor)) return false;
  if (rule.until !== undefined && (!validDay(rule.until) || rule.until < rule.anchor)) return false;
  const selectors = ['weekdays', 'monthDays', 'weekdayOrdinal', 'businessOrdinal', 'annualDates', 'lastMonthDay']
    .filter((key) => Object.hasOwn(rule, key));
  if (selectors.length > 1 || (selectors.length && rule.basis === 'completion')) return false;
  if (rule.weekdays !== undefined && (rule.unit !== 'week' || !ascending(rule.weekdays, 7))) return false;
  if (rule.monthDays !== undefined && (rule.unit !== 'month' || !ascending(rule.monthDays, 31))) return false;
  if (rule.lastMonthDay !== undefined && (rule.unit !== 'month' || rule.lastMonthDay !== true)) return false;
  if (rule.annualDates !== undefined && (
    rule.unit !== 'year' || rule.interval !== 1 || !Array.isArray(rule.annualDates) ||
    !rule.annualDates.length || rule.annualDates.length > 366 ||
    !rule.annualDates.every((value, i) => typeof value === 'string' &&
      validDay('2000-' + value) && (i === 0 || value > rule.annualDates[i - 1]))
  )) return false;
  if (rule.weekdayOrdinal !== undefined) {
    const value = rule.weekdayOrdinal;
    if (rule.unit !== 'month' || !plainObject(value) ||
        Object.keys(value).length !== 2 ||
        !Number.isInteger(value.weekday) || value.weekday < 1 || value.weekday > 7 ||
        ![-1, 1, 2, 3, 4, 5].includes(value.ordinal)) return false;
  }
  if (rule.businessOrdinal !== undefined &&
      (rule.unit !== 'month' || !Number.isInteger(rule.businessOrdinal) ||
       (rule.businessOrdinal !== -1 && (rule.businessOrdinal < 1 || rule.businessOrdinal > 23)))) return false;
  if (elapsed(rule)) {
    if (!validInstant(rule.anchorInstant) || rule.time !== null || selectors.length) return false;
    const clock = makeClock({ now: rule.anchorInstant, zone: rule.zone });
    if (clock.day !== rule.anchor) return false;
  } else if (Object.hasOwn(rule, 'anchorInstant')) return false;
  return true;
}

const difference = (a, b) => (Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / DAY;
const monthIndex = (day) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const monthStart = (index) => civilDay(Math.floor(index / 12), index % 12 + 1, 1);
const monthEnd = (index) => {
  const first = monthStart(index);
  if (!first) return null;
  const next = monthStart(index + 1);
  return next ? addDays(next, -1) : civilDay(9999, 12, 31);
};

function daysInMonth(rule, index) {
  const first = monthStart(index);
  const last = monthEnd(index);
  if (!first || !last) return [];
  const [year, month] = first.split('-').map(Number);
  const end = Number(last.slice(8));
  if (rule.monthDays) return rule.monthDays.map((day) => civilDay(year, month, day)).filter(Boolean);
  if (rule.lastMonthDay) return [last];
  if (rule.businessOrdinal !== undefined) {
    if (rule.businessOrdinal === -1) {
      let day = last;
      while (weekday(day) > 5) day = addDays(day, -1);
      return [day];
    }
    let count = 0;
    for (let d = 1; d <= end; d++) {
      const day = civilDay(year, month, d);
      if (weekday(day) <= 5 && ++count === rule.businessOrdinal) return [day];
    }
    return [];
  }
  if (rule.weekdayOrdinal) {
    const { weekday: wanted, ordinal } = rule.weekdayOrdinal;
    if (ordinal === -1) return [addDays(last, -((weekday(last) - wanted + 7) % 7))];
    const day = 1 + (wanted - weekday(first) + 7) % 7 + 7 * (ordinal - 1);
    return day <= end ? [civilDay(year, month, day)] : [];
  }
  // An interval anchored on the 31st clamps in February without drifting
  // to the 28th in March. Explicit monthDays instead skip missing dates.
  return [civilDay(year, month, Math.min(Number(rule.anchor.slice(8)), end))];
}

function calendarDay(rule, minimum) {
  const min = minimum < rule.anchor ? rule.anchor : minimum;
  if (rule.until && min > rule.until) return null;
  if (rule.unit === 'day' || (rule.unit === 'week' && !rule.weekdays)) {
    const step = rule.interval * (rule.unit === 'week' ? 7 : 1);
    return addDays(rule.anchor, Math.ceil(difference(min, rule.anchor) / step) * step);
  }
  if (rule.unit === 'week') {
    const firstWeek = addDays(rule.anchor, 1 - weekday(rule.anchor));
    const week = Math.floor(difference(min, firstWeek) / 7);
    let aligned = Math.ceil(week / rule.interval) * rule.interval;
    // At most the current aligned week and its successor are needed.
    for (let n = 0; n < 2; n++, aligned += rule.interval) {
      for (const day of rule.weekdays) {
        const candidate = addDays(firstWeek, aligned * 7 + day - 1);
        if (candidate && candidate >= min) return candidate;
      }
    }
    return null;
  }
  if (rule.annualDates) {
    const startYear = Number(min.slice(0, 4));
    for (let year = startYear; year <= Math.min(9999, startYear + 8); year++) {
      for (const date of rule.annualDates) {
        const [month, day] = date.split('-').map(Number);
        const candidate = civilDay(year, month, day);
        if (candidate && candidate >= min) return candidate;
      }
    }
    return null;
  }
  const step = rule.interval * (rule.unit === 'year' ? 12 : 1);
  const anchor = monthIndex(rule.anchor);
  let index = anchor + Math.ceil((monthIndex(min) - anchor) / step) * step;
  // Gregorian date/weekday patterns repeat every 400 years. This bound
  // prevents an impossible selector from scanning without limit.
  for (let attempts = 0; attempts < 4800 && index < 120000; attempts++, index += step) {
    const first = monthStart(index);
    if (!first || (rule.until && first > rule.until)) return null;
    const candidate = daysInMonth(rule, index).find((day) => day >= min);
    if (candidate) return candidate;
  }
  return null;
}

const invalid = (code) => ({ status: 'invalid', code });
const exhausted = () => ({ status: 'exhausted' });
function occurrenceAt(rule, instant, clock) {
  if (!Number.isFinite(+instant)) return invalid('out_of_range');
  const at = instant.toISOString();
  if (!/^\d{4}-/u.test(at)) return invalid('out_of_range');
  const local = clock.local(instant);
  if (rule.until && local.day > rule.until) return exhausted();
  return { status: 'next', day: local.day, time: elapsed(rule) ? local.time : rule.time, at,
    hasTime: elapsed(rule) || rule.time !== null };
}
function occurrenceOn(rule, day, clock) {
  if (!day) return rule.until ? exhausted() : invalid('no_calendar_occurrence');
  if (rule.until && day > rule.until) return exhausted();
  const matches = wallInstants(day, rule.time || '12:00', clock);
  if (matches.length !== 1)
    return invalid(matches.length ? 'ambiguous_wall_time' : 'nonexistent_wall_time');
  return occurrenceAt(rule, new Date(matches[0]), clock);
}
const elapsedStep = (rule) => rule.interval * (rule.unit === 'hour' ? 60 : 1) * MINUTE;

function fixedOccurrence(rule, threshold, inclusive) {
  const clock = makeClock({ now: threshold.toISOString(), zone: rule.zone });
  if (elapsed(rule)) {
    const anchor = Date.parse(rule.anchorInstant);
    const step = elapsedStep(rule);
    const delta = +threshold - anchor;
    const index = Math.max(0, inclusive ? Math.ceil(delta / step) : Math.floor(delta / step) + 1);
    return occurrenceAt(rule, new Date(anchor + index * step), clock);
  }
  const minimum = rule.time === null && !inclusive ? addDays(clock.day, 1) : clock.day;
  if (!minimum) return invalid('out_of_range');
  let day = calendarDay(rule, minimum);
  let result = occurrenceOn(rule, day, clock);
  if (result.status === 'next' && rule.time !== null &&
      (Date.parse(result.at) < +threshold || (!inclusive && Date.parse(result.at) === +threshold))) {
    day = calendarDay(rule, addDays(day, 1));
    result = occurrenceOn(rule, day, clock);
  }
  return result;
}

export function firstOccurrence(rule, reference) {
  if (!validateRecurrence(rule) || !validInstant(reference)) return invalid('invalid_rule');
  return fixedOccurrence(rule, new Date(reference), true);
}

/** No catch-up storm: return only the first future occurrence. */
export function nextOccurrence(rule, { currentAt, completedAt } = {}) {
  if (!validateRecurrence(rule) || !validInstant(currentAt) || !validInstant(completedAt))
    return invalid('invalid_rule_or_reference');
  const clock = makeClock({ now: completedAt, zone: rule.zone });
  if (rule.basis === 'completion') {
    if (elapsed(rule))
      return occurrenceAt(rule, new Date(Date.parse(completedAt) + elapsedStep(rule)), clock);
    const day = rule.unit === 'month' || rule.unit === 'year'
      ? addMonths(clock.day, rule.interval * (rule.unit === 'year' ? 12 : 1))
      : addDays(clock.day, rule.interval * (rule.unit === 'week' ? 7 : 1));
    return occurrenceOn(rule, day, clock);
  }
  return fixedOccurrence(rule, new Date(Math.max(Date.parse(currentAt), Date.parse(completedAt))), false);
}

// Deadline is independent for new rules; legacy repeatDates remains untouched.
export function recurrenceSchedulePatch(occurrence) {
  if (occurrence.status !== 'next') throw new TypeError('Expected next occurrence');
  return { scheduled_at: occurrence.at, scheduled_has_time: occurrence.hasTime };
}
