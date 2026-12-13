// Strict whole-clause grammar. No partially recognized recurrence is saved.
// The composer and explicit Repeat field use the same domain grammar.
import { firstOccurrence, validateRecurrence } from '../../../../domain/recurrence.mjs';
import { addDays, civilDay, makeClock, wallInstants, weekday } from './calendar.mjs';
import { dayParts, months, normalizeWord, units, weekdays } from './lexicon.mjs';
import { parseTaskInput, removeIntentSpans } from './one-off.mjs';

const aliases = new Map([
  ['daily', { unit: 'day' }],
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
    return finish({ unit: 'week', interval: 2, weekdays: [weekdays.get(alternate[1])], skipFirst: true });
  const selectedWeeks = rest.match(/^(\d{1,5})\s+(?:weeks?|недел[ьи]|недель)\s+(?:on|по)\s+(.+)$/u);
  if (selectedWeeks) {
    const days = splitList(selectedWeeks[2]);
    if (days.every((word) => weekdays.has(word)))
      return finish({ unit: 'week', interval: Number(selectedWeeks[1]), weekdays: uniqueSorted(days.map((word) => weekdays.get(word))) });
  }
  const interval = rest.match(/^(?:(\d{1,5})\s+)?(\S+)$/u);
  if (interval && units.has(interval[2]))
    return finish({ unit: units.get(interval[2]), interval: Number(interval[1] || 1) });

  const dayList = splitList(rest);
  if (dayList.every((word) => weekdays.has(word)))
    return finish({
      unit: 'week',
      weekdays: uniqueSorted(dayList.map((word) => weekdays.get(word))),
    });
  const annualDates = dayList.map(readAnnualDate);
  if (annualDates.every(Boolean))
    return finish({ unit: 'year', annualDates: [...new Set(annualDates)].sort() });
  if (/^(?:last day(?: of the month)?|последний день(?: месяца)?|последнее число(?: месяца)?)$/u.test(rest))
    return finish({ unit: 'month', lastMonthDay: true });
  const monthDays = rest.replace(/\s+(?:число|числа|of the month)$/u, '');
  const values = splitList(monthDays).map(readNumber);
  if (values.every((value) => value !== null))
    return finish({ unit: 'month', monthDays: uniqueSorted(values) });
  const business = rest.match(
    /^(\S+)\s+(?:рабочий день|business day|workday|weekday)(?: месяца| of the month)?$/u,
  );
  if (business && readOrdinal(business[1]) !== null)
    return finish({ unit: 'month', businessOrdinal: readOrdinal(business[1]) });
  const ordinal = rest.match(/^(\S+)\s+(\S+)(?:\s+(?:месяца|of the month))?$/u);
  if (ordinal && readOrdinal(ordinal[1]) !== null && weekdays.has(ordinal[2]))
    return finish({
      unit: 'month',
      weekdayOrdinal: {
        weekday: weekdays.get(ordinal[2]),
        ordinal: readOrdinal(ordinal[1]),
      },
    });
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
  // A date bound is parsed with the same strict one-off grammar. Restrict
  // modifier order instead of guessing at combinations we cannot evaluate.
  const bounds = clause.match(/^(.+?)\s+(?:с|from)\s+(.+?)(?:\s+(?:до|until)\s+(.+))?$/u);
  if (bounds) {
    clause = bounds[1];
    start = readWholeDate(bounds[2], reference);
    if (!start) return { status: 'unsupported' };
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
    clause = timed[1];
    time = readWholeTime(timed[2], reference);
    if (!time) return { status: 'unsupported' };
  }
  if (!timed) {
    const suffix = clause.match(/^(.+?)\s+(\d{1,2}:\d{2}(?:\s*(?:am|pm))?|\d{1,2}\s*(?:am|pm)|\S+)$/u);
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
