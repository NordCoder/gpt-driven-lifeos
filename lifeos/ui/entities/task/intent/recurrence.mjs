// Strict whole-clause grammar. No partially recognized recurrence is saved.
// The composer and explicit Repeat field use the same domain grammar.
import { firstOccurrence, validateRecurrence } from '../../../../domain/recurrence.mjs';
import { addDays, addMonths, civilDay, makeClock, wallInstants, weekday } from './calendar.mjs';
import { dayParts, months, normalizeWord, units, weekdays } from './lexicon.mjs';
import { parseTaskInput, removeIntentSpans } from './one-off.mjs';

const aliases = new Map([
  ['daily', { unit: 'day' }],
  ['everyday', { unit: 'day' }],
  ['ежедневно', { unit: 'day' }],
  ['weekly', { unit: 'week' }],
  ['еженедельно', { unit: 'week' }],
  ['monthly', { unit: 'month' }],
  ['ежемесячно', { unit: 'month' }],
  ['yearly', { unit: 'year' }],
  ['annually', { unit: 'year' }],
  ['ежегодно', { unit: 'year' }],
  ['через день', { unit: 'day', interval: 2 }],
  ['every other day', { unit: 'day', interval: 2 }],
  ['по будням', { unit: 'week', weekdays: [1, 2, 3, 4, 5] }],
  ['weekdays', { unit: 'week', weekdays: [1, 2, 3, 4, 5] }],
  ['quarterly', { unit: 'month', interval: 3 }],
  ['ежеквартально', { unit: 'month', interval: 3 }],
]);
const annualHolidays = new Map([
  ['new year day', '01-01'],
  ["new year's day", '01-01'],
  ['новый год', '01-01'],
  ['valentine', '02-14'],
  ["valentine's day", '02-14'],
  ['день святого валентина', '02-14'],
  ['день валентина', '02-14'],
  ['halloween', '10-31'],
  ['хэллоуин', '10-31'],
  ['new year eve', '12-31'],
  ["new year's eve", '12-31'],
  ['канун нового года', '12-31'],
]);
const ordinals = new Map([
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
  ['четвертый', 4],
  ['fourth', 4],
  ['пятую', 5],
  ['пятый', 5],
  ['fifth', 5],
  ['последнюю', -1],
  ['последний', -1],
  ['last', -1],
]);
const splitList = (value) => value.split(/\s*(?:,\s*(?:and\s+|и\s+)?|\s+и\s+|\s+and\s+)\s*/u);
const readNumber = (value) => {
  const match = value.match(/^(\d{1,2})(?:-е|-го|-й|-я|-ю|st|nd|rd|th)?$/u);
  return match ? Number(match[1]) : null;
};
const readOrdinal = (value) => ordinals.get(value) ?? readNumber(value);
function readAnnualDate(value) {
  const match = value.match(/^(\S+)\s+(\S+)$/u);
  if (!match) return null;
  const month = months.get(match[1]) ?? months.get(match[2]);
  const day = months.has(match[1]) ? readNumber(match[2]) : readNumber(match[1]);
  return month && day ? civilDay(2000, month, day)?.slice(5) || null : null;
}
const uniqueSorted = (items) => [...new Set(items)].sort((a, b) => a - b);
const ordinalKey = (value) => ((value.month ?? 0) * 7 + value.weekday) * 7 + value.ordinal + 1;
const uniqueOrdinals = (items) =>
  [...new Map(items.map((item) => [ordinalKey(item), item])).values()].sort(
    (a, b) => ordinalKey(a) - ordinalKey(b),
  );
function readWeekdayOrdinal(value, annual = false) {
  const match = annual
    ? value.match(/^(\S+)\s+(\S+)\s+(?:of\s+)?(\S+)$/u)
    : value.match(/^(\S+)\s+(\S+)$/u);
  if (!match) return null;
  const ordinal = readOrdinal(match[1]);
  const weekday = weekdays.get(match[2]);
  const month = annual ? months.get(match[3]) : null;
  return ordinal !== null && weekday && (!annual || month)
    ? { weekday, ordinal, ...(annual && { month }) }
    : null;
}
function readBusinessOrdinal(value) {
  const match = value.match(/^(\S+)\s+(?:рабочий день|business day|workday|weekday)$/u);
  return match ? readOrdinal(match[1]) : null;
}
const normalize = (value) => normalizeWord(value.trim()).replace(/\s+/gu, ' ');

function readFrequency(clause) {
  if (aliases.has(clause)) return { ...aliases.get(clause), basis: 'scheduled' };
  const head = clause.match(/^(?:every|ev|кажд(?:ый|ую|ое|ые)?)(!?)\s+(.+)$/u);
  if (!head) return null;
  const basis = head[1] ? 'completion' : 'scheduled';
  const rest = head[2];
  const finish = (value) => ({ ...value, basis });
  if (['будний день', 'рабочий день', 'weekdays', 'weekday', 'workday'].includes(rest))
    return finish({ unit: 'week', weekdays: [1, 2, 3, 4, 5] });
  if (['выходные', 'weekend', 'weekends'].includes(rest))
    return finish({ unit: 'week', weekdays: [6, 7] });
  if (['квартал', 'quarter'].includes(rest)) return finish({ unit: 'month', interval: 3 });
  const alternate = rest.match(/^(?:other|второй|вторую|второе|два|две)\s+(\S+)$/u);
  if (alternate && units.has(alternate[1]))
    return finish({ unit: units.get(alternate[1]), interval: 2 });
  if (alternate && weekdays.has(alternate[1]))
    return finish({
      unit: 'week',
      interval: 2,
      weekdays: [weekdays.get(alternate[1])],
      skipFirst: true,
    });
  const selectedWeeks = rest.match(/^(\d{1,5})\s+(?:weeks?|недел[ьи]|недель)\s+(?:on|по)\s+(.+)$/u);
  if (selectedWeeks) {
    const days = splitList(selectedWeeks[2]);
    if (days.every((word) => weekdays.has(word)))
      return finish({
        unit: 'week',
        interval: Number(selectedWeeks[1]),
        weekdays: uniqueSorted(days.map((word) => weekdays.get(word))),
      });
  }
  const businessInterval = rest.match(
    /^(\d{1,5})\s+(?:workdays?|business days?|рабоч(?:ий день|их (?:дня|дней)|ие дни))$/u,
  );
  if (businessInterval)
    return finish({ unit: 'day', interval: Number(businessInterval[1]), businessInterval: true });
  const interval = rest.match(/^(?:(\d{1,5})\s+)?(\S+)$/u);
  if (interval && units.has(interval[2]))
    return finish({ unit: units.get(interval[2]), interval: Number(interval[1] || 1) });

  const dayList = splitList(rest);
  if (dayList.every((word) => weekdays.has(word)))
    return finish({
      unit: 'week',
      weekdays: uniqueSorted(dayList.map((word) => weekdays.get(word))),
    });
  const annualOrdinals = dayList.map((value) => readWeekdayOrdinal(value, true));
  if (annualOrdinals.every(Boolean))
    return finish({ unit: 'year', annualWeekdayOrdinals: uniqueOrdinals(annualOrdinals) });
  const annualDates = dayList.map((value) => annualHolidays.get(value) ?? readAnnualDate(value));
  if (annualDates.every(Boolean))
    return finish({ unit: 'year', annualDates: [...new Set(annualDates)].sort() });
  if (
    /^(?:last day(?: of the month)?|последний день(?: месяца)?|последнее число(?: месяца)?)$/u.test(
      rest,
    )
  )
    return finish({ unit: 'month', lastMonthDay: true });
  const monthDays = rest.replace(/\s+(?:число|числа|of the month)$/u, '');
  const values = splitList(monthDays).map(readNumber);
  if (values.every((value) => value !== null))
    return finish({ unit: 'month', monthDays: uniqueSorted(values) });
  const monthClause = rest.replace(/\s+(?:месяца|of the month)$/u, '');
  const businessOrdinals = splitList(monthClause).map(readBusinessOrdinal);
  if (businessOrdinals.every((value) => value !== null)) {
    const values = uniqueSorted(businessOrdinals);
    return finish(
      values.length === 1
        ? { unit: 'month', businessOrdinal: values[0] }
        : { unit: 'month', businessOrdinals: values },
    );
  }
  let monthlyOrdinals = splitList(monthClause).map((value) => readWeekdayOrdinal(value));
  // Also accept a shared weekday, e.g. every 2nd and 4th Friday.
  if (!monthlyOrdinals.every(Boolean)) {
    const shared = monthClause.match(/^(.+)\s+(\S+)$/u);
    if (shared && weekdays.has(shared[2]))
      monthlyOrdinals = splitList(shared[1]).map((value) =>
        readWeekdayOrdinal(value + ' ' + shared[2]),
      );
  }
  if (monthlyOrdinals.every(Boolean)) {
    const values = uniqueOrdinals(monthlyOrdinals);
    return finish(
      values.length === 1
        ? { unit: 'month', weekdayOrdinal: values[0] }
        : { unit: 'month', weekdayOrdinals: values },
    );
  }
  return null;
}

// The historical repeat field has only daily, weekly and single-weekday
// semantics. Reuse the same frequency grammar, but never downgrade advanced
// rules to a legacy cadence that would discard timing or selectors.
export function legacyRepeatCadence(raw, { allowBareWeekday = false } = {}) {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  const clause = normalize(raw);
  // Old records may have a bare weekday in the repeat field even though
  // explicit legacy edits never allowed one. Preserve those stored records.
  if (allowBareWeekday && weekdays.has(clause))
    return { unit: 'week', weekday: weekdays.get(clause) };
  const frequency = readFrequency(clause);
  if (
    !frequency ||
    frequency.basis !== 'scheduled' ||
    (frequency.interval ?? 1) !== 1 ||
    frequency.businessInterval ||
    !['day', 'week'].includes(frequency.unit)
  )
    return null;
  if (frequency.weekdays) {
    if (frequency.weekdays.length !== 1) return null;
    return { unit: 'week', weekday: frequency.weekdays[0] };
  }
  return { unit: frequency.unit };
}

function readWholeDate(text, reference) {
  const { candidates } = parseTaskInput(text, reference);
  const [c] = candidates;
  return candidates.length === 1 &&
    c.start === 0 &&
    c.end === text.length &&
    c.kind === 'schedule' &&
    c.status === 'valid' &&
    c.value?.day &&
    !c.value.time
    ? c.value.day
    : null;
}

function readWholeTime(text, reference) {
  const raw = 'today ' + text;
  // Here we parse a wall-clock label, not today's actual occurrence. The
  // recurrence evaluator checks the selected occurrence's real zone/date.
  const { candidates } = parseTaskInput(raw, { ...reference, zone: 'UTC' });
  const [c] = candidates;
  return candidates.length === 1 &&
    c.start === 0 &&
    c.end === raw.length &&
    c.kind === 'schedule' &&
    c.status === 'valid' &&
    c.value?.time &&
    !c.durationMinutes
    ? c.value.time
    : null;
}

export function parseRecurrencePhrase(raw, reference) {
  if (typeof raw !== 'string' || raw.length > 300) return { status: 'unsupported' };
  let clause = normalize(raw)
    .replace(/,?\s+(?:начиная с|starting(?: on)?)\s+(?!at\s)/u, ' from ')
    .replace(/,?\s+(?:заканчивая(?: в)?|ending(?: on)?)\s+/u, ' until ');
  let start,
    until,
    time = null;
  const duration = clause.match(/^(.+?)\s+(?:for|в течение)\s+(\d{1,5})\s+(\S+)$/u);
  if (duration) clause = duration[1];
  // A date bound is parsed with the same strict one-off grammar. Restrict
  // modifier order instead of guessing at combinations we cannot evaluate.
  const bounds = clause.match(/^(.+?)\s+(?:с|from)\s+(.+?)(?:\s+(?:до|until)\s+(.+))?$/u);
  if (bounds) {
    clause = bounds[1];
    start = readWholeDate(bounds[2], reference);
    if (!start) {
      // Todoist also writes elapsed anchors as "starting 6 am" or
      // "с 9:00". A date bound must never silently become a clock time.
      const frequency = readFrequency(clause);
      const explicitClock = /^\d{1,2}:\d{2}(?:\s*(?:am|pm))?$|^\d{1,2}\s*(?:am|pm)$/u;
      if (
        !['minute', 'hour'].includes(frequency?.unit) ||
        !(explicitClock.test(bounds[2]) || dayParts.has(bounds[2]))
      )
        return { status: 'unsupported' };
      time = readWholeTime('at ' + bounds[2], reference);
      if (!time) return { status: 'unsupported' };
    }
    if (bounds[3]) {
      until = readWholeDate(bounds[3], reference);
      if (!until) return { status: 'unsupported' };
    }
  } else {
    const end = clause.match(/^(.+?)\s+(?:до|until)\s+(.+)$/u);
    if (end) {
      clause = end[1];
      until = readWholeDate(end[2], reference);
      if (!until) return { status: 'unsupported' };
    }
  }
  const timed = clause.match(/^(.+?)\s+(?:starting\s+)?((?:в|at)\s+.+)$/u);
  if (timed) {
    if (time !== null) return { status: 'unsupported' };
    clause = timed[1];
    time = readWholeTime(timed[2], reference);
    if (!time) return { status: 'unsupported' };
  }
  if (!timed && time === null) {
    const suffix = clause.match(
      /^(.+?)\s+(\d{1,2}:\d{2}(?:\s*(?:am|pm))?|\d{1,2}\s*(?:am|pm)|\S+)$/u,
    );
    if (suffix && (/[\d:]/u.test(suffix[2][0]) || dayParts.has(suffix[2]))) {
      const candidate = readFrequency(suffix[1]);
      const wallTime = candidate && readWholeTime('at ' + suffix[2], reference);
      if (wallTime) {
        clause = suffix[1];
        time = wallTime;
      }
    }
  }
  const parsedFrequency = readFrequency(clause);
  if (!parsedFrequency) return { status: 'unsupported' };
  const { skipFirst, ...frequency } = parsedFrequency;
  const clock = makeClock(reference);
  const isElapsed = ['minute', 'hour'].includes(frequency.unit);
  if (duration) {
    const amount = Number(duration[2]);
    const unit = units.get(duration[3]);
    if (until || amount < 1 || amount > 10000 || !['day', 'week', 'month', 'year'].includes(unit))
      return { status: 'unsupported' };
    const from = start || clock.day;
    const exclusive =
      unit === 'month' || unit === 'year'
        ? addMonths(from, amount * (unit === 'year' ? 12 : 1))
        : addDays(from, amount * (unit === 'week' ? 7 : 1));
    until = exclusive && addDays(exclusive, -1);
    if (!until) return { status: 'invalid' };
  }
  if (isElapsed && start) return { status: 'unsupported' };
  let anchor = start || clock.day;
  if (skipFirst && !start) {
    const offset = (frequency.weekdays[0] - weekday(anchor) + 7) % 7;
    anchor = addDays(anchor, offset + 7);
  }
  let anchorInstant = clock.instant.toISOString();
  if (isElapsed && time !== null) {
    const instants = wallInstants(anchor, time, clock);
    if (instants.length !== 1) return { status: 'invalid' };
    anchorInstant = instants[0];
  }
  const rule = {
    version: 1,
    interval: 1,
    ...frequency,
    anchor,
    zone: clock.zone,
    time: isElapsed ? null : time,
    ...(start && { start }),
    ...(until && { until }),
    ...(isElapsed && { anchorInstant }),
  };
  if (!validateRecurrence(rule)) return { status: 'invalid' };
  const first = firstOccurrence(rule, clock.instant.toISOString());
  if (first.status !== 'next') return { status: 'invalid', code: first.code || first.status };
  return { status: 'valid', rule, first };
}

// Expand the reserved tail into a rule and (if present) an independent
// deadline candidate. No partial recurrence may be consumed.
export function expandRecurrenceCandidates(parsed, reference) {
  const span = parsed.candidates.find(
    (candidate) =>
      candidate.kind === 'recurrence' ||
      (candidate.kind === 'schedule' && /^через день(?:\s|$)/iu.test(candidate.text)),
  );
  if (!span) return parsed;
  const fail = (status = 'unsupported') => ({
    ...parsed,
    candidates: parsed.candidates.map((candidate) =>
      candidate === span
        ? { ...candidate, kind: 'recurrence', status, value: null }
        : candidate.kind === 'schedule'
          ? { ...candidate, status: 'ambiguous' }
          : candidate,
    ),
  });
  if (parsed.candidates.some((candidate) => candidate !== span && candidate.kind === 'schedule'))
    return fail('ambiguous');
  let phrase = span.text;
  let deadline;
  const braced = phrase.match(/\s+(\{[^{}]+\})$/u);
  if (braced) {
    const { candidates } = parseTaskInput(braced[1], reference);
    const [candidate] = candidates;
    if (
      candidates.length !== 1 ||
      candidate.kind !== 'deadline' ||
      candidate.status !== 'valid' ||
      candidate.start !== 0 ||
      candidate.end !== braced[1].length
    )
      return fail();
    const start = span.end - braced[1].length;
    deadline = { ...candidate, start, end: span.end };
    phrase = phrase.slice(0, -braced[0].length);
  }
  const result = parseRecurrencePhrase(phrase, reference);
  if (result.status !== 'valid') return fail(result.status);
  const expanded = {
    ...span,
    kind: 'recurrence',
    text: phrase,
    end: span.start + phrase.length,
    status: 'valid',
    value: result.rule,
    first: result.first,
  };
  return {
    ...parsed,
    candidates: [
      ...parsed.candidates.flatMap((candidate) => (candidate === span ? [expanded] : [candidate])),
      ...(deadline ? [deadline] : []),
    ],
  };
}

export function parseRecurringTaskInput(raw, reference) {
  const parsed = expandRecurrenceCandidates(parseTaskInput(raw, reference), reference);
  const span = parsed.candidates.find((candidate) => candidate.kind === 'recurrence');
  if (!span) return { title: raw, consumedSpans: [] };
  const invalid = (code = 'unsupported') => ({ title: raw, consumedSpans: [], diagnostic: code });
  if (span.status !== 'valid') return invalid(span.status);
  const deadlines = parsed.candidates.filter((candidate) => candidate.kind === 'deadline');
  if (
    deadlines.length > 1 ||
    deadlines.some((candidate) => candidate.status !== 'valid') ||
    parsed.candidates.some((candidate) => candidate !== span && candidate.kind !== 'deadline')
  )
    return invalid();
  const consumedSpans = [span, ...deadlines]
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start);
  const title = removeIntentSpans(raw, consumedSpans);
  if (!title) return invalid('empty_title');
  return {
    title,
    recurrence: span.value,
    schedule: { day: span.first.day, time: span.first.time },
    first: span.first,
    ...(deadlines.length ? { deadline: deadlines[0].value } : {}),
    consumedSpans,
  };
}
