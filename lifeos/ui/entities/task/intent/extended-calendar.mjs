// Extended civil-calendar grammar. Only fixed-date holidays are recognized.
// Named months without a year select the next matching occurrence, whereas
// an explicitly named year or "this month" never silently rolls forward.
import {
  addDays,
  addMonths,
  civilDay,
  dateWithoutYear,
  weekday,
} from '../../../../domain/time/calendar.mjs';
import {
  alternatives,
  months,
  normalizeWord,
  units,
  weekdays,
} from '../../../../domain/time/lexicon.mjs';

const pattern = (source) => new RegExp('^(?:' + source + ')(?![\\p{L}\\p{N}_])', 'iu');
const monthNames = alternatives(months);
const dayNames = alternatives(weekdays);
const unitNames = alternatives(units);
const ordinalWords = new Map([
  ['первую', 1],
  ['первый', 1],
  ['first', 1],
  ['вторую', 2],
  ['второй', 2],
  ['second', 2],
  ['третью', 3],
  ['третий', 3],
  ['third', 3],
  ['четвертую', 4],
  ['четвёртую', 4],
  ['четвертый', 4],
  ['четвёртый', 4],
  ['fourth', 4],
  ['пятую', 5],
  ['пятый', 5],
  ['fifth', 5],
  ['последнюю', -1],
  ['последний', -1],
  ['last', -1],
]);
const monthSelector =
  '(?:месяца|месяц|this month|next month|month|следующего месяца|' + monthNames + ')';
const monthBoundary = pattern(
  '(?:(?:в|at|on)\\s+)?(?:the\\s+)?(начале|начало|середине|середина|конце|конец|start|beginning|middle|end)\\s+(?:of\\s+(?:the\\s+)?)?(' +
    monthSelector +
    ')(?:\\s+(\\d{4}))?',
);
const monthlyOrdinal = pattern(
  '(?:(?:в|во|on)\\s+)?(?:the\\s+)?(' +
    alternatives(ordinalWords) +
    ')\\s+(' +
    dayNames +
    ')\\s+(?:(?:of|in)\\s+(?:the\\s+)?)?(' +
    monthSelector +
    ')(?:\\s+(\\d{4}))?',
);
const relativeAnchor = pattern(
  '(?:(за|через|in)\\s+)?(?:(\\d{1,5})\\s+)?(' + unitNames + ')\\s+(до|после|before|after)',
);
const fixedHolidays = [
  [pattern('(?:на\\s+)?новый\\s+год|(?:on\\s+)?new year(?:\\x27s day)?'), 1, 1],
  [pattern('(?:на\\s+)?хэллоуин|(?:on\\s+)?halloween'), 10, 31],
];
const laterThisWeek = pattern('(?:позже\\s+на\\s+этой\\s+неделе|later\\s+this\\s+week)');
const someday = pattern('(?:когда-нибудь|когда\\s+нибудь|someday)');

function matchDate(length, day, status = 'valid') {
  return {
    length,
    value: { day, time: null },
    status: day ? status : status === 'valid' ? 'invalid' : status,
  };
}

function endOfMonth(first) {
  const next = addMonths(first, 1);
  return next ? addDays(next, -1) : first === '9999-12-01' ? '9999-12-31' : null;
}

function monthlyDate(selector, year, clock, selectDay) {
  const current = clock.day.slice(0, 7) + '-01';
  const word = normalizeWord(selector);
  if (['месяца', 'месяц', 'this month', 'month'].includes(word))
    return year ? null : selectDay(current);
  if (['next month', 'следующего месяца'].includes(word)) {
    const next = addMonths(current, 1);
    return year || !next ? null : selectDay(next);
  }
  const month = months.get(word);
  if (!month) return null;
  const firstYear = Number(year || clock.day.slice(0, 4));
  for (let offset = 0; offset <= (year ? 0 : 28); offset++) {
    const first = civilDay(firstYear + offset, month, 1);
    if (!first) return null;
    const candidate = selectDay(first);
    if (candidate && (year || candidate >= clock.day)) return candidate;
  }
  return null;
}

function nthWeekday(first, wanted, ordinal) {
  const last = endOfMonth(first);
  if (!last) return null;
  if (ordinal === -1) return addDays(last, -((weekday(last) - wanted + 7) % 7));
  const result = addDays(first, ((wanted - weekday(first) + 7) % 7) + 7 * (ordinal - 1));
  return result && result.slice(0, 7) === first.slice(0, 7) ? result : null;
}

/**
 * readBasicDate is the bounded one-off grammar, not this function recursively.
 * Invalid relative clauses reserve the whole remainder instead of interpreting
 * just the anchor as a different date. Nested offsets are not supported.
 */
export function readExtendedDate(input, clock, readBasicDate) {
  let m = input.match(relativeAnchor);
  if (m) {
    const cue = normalizeWord(m[1] || '');
    const direction = normalizeWord(m[4]);
    const before = direction === 'до' || direction === 'before';
    const unit = units.get(normalizeWord(m[3]));
    const count = Number(m[2] || 1);
    const rest = input.slice(m[0].length);
    const space = rest.match(/^\s+/u)?.[0] || '';
    const anchorText = rest.slice(space.length);
    const anchor = space && readBasicDate(anchorText, clock);
    if (
      !anchor ||
      anchor.status !== 'valid' ||
      !anchor.value?.day ||
      anchor.value.time ||
      ['hour', 'minute'].includes(unit) ||
      count > 10_000 ||
      (cue === 'за' && !before) ||
      (cue === 'через' && before) ||
      (!m[1] && !m[2] && !['before', 'after'].includes(direction)) ||
      relativeAnchor.test(anchorText)
    )
      return matchDate(input.length, null, 'unsupported');
    const amount = (before ? -1 : 1) * count;
    const day =
      unit === 'month' || unit === 'year'
        ? addMonths(anchor.value.day, amount * (unit === 'year' ? 12 : 1))
        : addDays(anchor.value.day, amount * (unit === 'week' ? 7 : 1));
    return matchDate(m[0].length + space.length + anchor.length, day);
  }
  m = input.match(monthBoundary);
  if (m) {
    const part = normalizeWord(m[1]);
    const day = monthlyDate(m[2], m[3], clock, (first) => {
      if (['конце', 'конец', 'end'].includes(part)) return endOfMonth(first);
      if (['середине', 'середина', 'middle'].includes(part)) return addDays(first, 14);
      return first;
    });
    return matchDate(m[0].length, day);
  }
  m = input.match(monthlyOrdinal);
  if (m) {
    const ordinal = ordinalWords.get(normalizeWord(m[1]));
    const wanted = weekdays.get(normalizeWord(m[2]));
    const day = monthlyDate(m[3], m[4], clock, (first) => nthWeekday(first, wanted, ordinal));
    return matchDate(m[0].length, day);
  }
  for (const [holiday, month, day] of fixedHolidays) {
    m = input.match(holiday);
    if (m) return matchDate(m[0].length, dateWithoutYear(month, day, clock.day));
  }
  m = input.match(laterThisWeek);
  if (m) {
    const distance = (5 - weekday(clock.day) + 7) % 7;
    return matchDate(m[0].length, addDays(clock.day, distance || 7));
  }
  m = input.match(someday);
  if (m) return matchDate(m[0].length, addMonths(clock.day, 2));
  return null;
}

// Bare numbers and ordinals are only meaningful inside a dedicated date field.
export function readDayOfMonthField(raw, clock) {
  const match = raw.match(/^(?:на\s+)?(\d{1,2})(?:-е|-го|st|nd|rd|th)?$/iu);
  if (!match) return null;
  const day = Number(match[1]);
  if (day < 1 || day > 31) return null;
  const current = clock.day.slice(0, 7) + '-01';
  for (let offset = 0; offset < 12; offset++) {
    const first = addMonths(current, offset);
    if (!first) return null;
    const [year, month] = first.split('-').map(Number);
    const candidate = civilDay(year, month, day);
    if (candidate && candidate >= clock.day) return candidate;
  }
  return null;
}
