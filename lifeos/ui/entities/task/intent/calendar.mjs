// Pure civil-time arithmetic. The reference clock and IANA zone are explicit.
const DAY = 86_400_000;
const pad = (value) => String(value).padStart(2, '0');

export function civilDay(year, month, day) {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const key = String(year).padStart(4, '0') + '-' + pad(month) + '-' + pad(day);
  const date = new Date(key + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === key ? key : null;
}

export function addDays(day, amount) {
  const date = new Date(Date.parse(day + 'T00:00:00Z') + amount * DAY);
  if (!Number.isFinite(+date)) return null;
  const key = date.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

export function addMonths(day, amount) {
  const [year, month, date] = day.split('-').map(Number);
  const index = year * 12 + month - 1 + amount;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  for (let d = date; d >= 1; d--) {
    const key = civilDay(nextYear, nextMonth, d);
    if (key) return key;
  }
  return null;
}

export function weekday(day) {
  return new Date(day + 'T00:00:00Z').getUTCDay() || 7;
}

export function dateWithoutYear(month, day, referenceDay) {
  const year = Number(referenceDay.slice(0, 4));
  for (let offset = 0; offset <= 8; offset++) {
    const key = civilDay(year + offset, month, day);
    if (key && key >= referenceDay) return key;
  }
  return null;
}

export function makeClock({ now, zone, dateOrder = 'DMY', weekStart = 1, weekendStart = 6 }) {
  const instant = new Date(now);
  const explicitInstant = typeof now !== 'string' || /(?:Z|[+-]\d{2}:\d{2})$/iu.test(now);
  if (
    !explicitInstant ||
    !Number.isFinite(+instant) ||
    !zone ||
    !['DMY', 'MDY'].includes(dateOrder)
  )
    throw new TypeError('An explicit reference instant, zone and valid date order are required');
  if (![weekStart, weekendStart].every((n) => Number.isInteger(n) && n >= 1 && n <= 7))
    throw new TypeError('Invalid week configuration');

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const local = (value) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(value).map(({ type, value: part }) => [type, part]),
    );
    return {
      day: parts.year.padStart(4, '0') + '-' + parts.month + '-' + parts.day,
      time: parts.hour + ':' + parts.minute,
    };
  };
  return { ...local(instant), instant, local, zone, dateOrder, weekStart, weekendStart };
}

// Sample offsets around the requested wall time, then round-trip candidate
// instants. This detects DST gaps and does not normalize a missing local hour.
export function wallInstants(day, time, clock) {
  const wall = Date.parse(day + 'T' + time + ':00Z');
  if (!Number.isFinite(wall)) return [];
  const matches = new Set();
  for (const delta of [-DAY * 2, -DAY, 0, DAY, DAY * 2]) {
    const probe = wall + delta;
    const local = clock.local(new Date(probe));
    const offset = Date.parse(local.day + 'T' + local.time + ':00Z') - probe;
    const candidate = wall - offset;
    const actual = clock.local(new Date(candidate));
    if (actual.day === day && actual.time === time) matches.add(new Date(candidate).toISOString());
  }
  return [...matches].sort();
}
