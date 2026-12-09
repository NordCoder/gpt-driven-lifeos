// Strict whole-clause grammar. No partially recognized recurrence is saved.
// The composer and explicit Repeat field use the same domain grammar.
import { firstOccurrence, validateRecurrence } from '../../../../domain/recurrence.mjs';
import { makeClock } from './calendar.mjs';
import { normalizeWord, units, weekdays } from './lexicon.mjs';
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
const splitList = (value) => value.split(/\s*(?:,|\s+и\s+|\s+and\s+)\s*/u);
const uniqueSorted = (items) => [...new Set(items)].sort((a, b) => a - b);
const normalize = (value) => normalizeWord(value.trim()).replace(/\s+/gu, ' ');

function readFrequency(clause) {
  if (aliases.has(clause)) return { ...aliases.get(clause), basis: 'scheduled' };
  const head = clause.match(/^(?:every|кажд(?:ый|ую|ое|ые))(!?)\s+(.+)$/u);
  if (!head) return null;
  const basis = head[1] ? 'completion' : 'scheduled';
  const rest = head[2];
  const finish = (value) => ({ ...value, basis });
  if (['будний день', 'рабочий день', 'weekdays', 'weekday'].includes(rest))
    return finish({ unit: 'week', weekdays: [1, 2, 3, 4, 5] });
  if (['выходные', 'weekend', 'weekends'].includes(rest))
    return finish({ unit: 'week', weekdays: [6, 7] });
  if (['квартал', 'quarter'].includes(rest)) return finish({ unit: 'month', interval: 3 });
  const alternate = rest.match(/^other\s+(\S+)$/u);
  if (alternate && units.has(alternate[1]))
    return finish({ unit: units.get(alternate[1]), interval: 2 });
  const interval = rest.match(/^(?:(\d{1,5})\s+)?(\S+)$/u);
  if (interval && units.has(interval[2]))
    return finish({ unit: units.get(interval[2]), interval: Number(interval[1] || 1) });

  const dayList = splitList(rest);
  if (dayList.every((word) => weekdays.has(word)))
    return finish({
      unit: 'week',
      weekdays: uniqueSorted(dayList.map((word) => weekdays.get(word))),
    });
  const monthDays = rest.match(/^(.+?)\s+(?:число|числа|of the month)$/u);
  if (monthDays) {
    const values = splitList(monthDays[1]).map((part) =>
      part.match(/^(\d{1,2})(?:-е|-го|st|nd|rd|th)?$/u),
    );
    if (values.every(Boolean))
      return finish({
        unit: 'month',
        monthDays: uniqueSorted(values.map((match) => Number(match[1]))),
      });
  }
  const business = rest.match(
    /^(первый|последний|first|last)\s+(?:рабочий день|business day|weekday)(?: месяца| of the month)?$/u,
  );
  if (business) return finish({ unit: 'month', businessOrdinal: ordinals.get(business[1]) });
  const ordinal = rest.match(/^(\S+)\s+(\S+)\s+(?:месяца|of the month)$/u);
  if (ordinal && ordinals.has(ordinal[1]) && weekdays.has(ordinal[2]))
    return finish({
      unit: 'month',
      weekdayOrdinal: {
        weekday: weekdays.get(ordinal[2]),
        ordinal: ordinals.get(ordinal[1]),
      },
    });
  return null;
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
  const { candidates } = parseTaskInput(raw, reference);
  const [c] = candidates;
  return candidates.length === 1 &&
    c.start === 0 &&
    c.end === raw.length &&
    c.kind === 'schedule' &&
    c.status === 'valid' &&
    c.value?.time
    ? c.value.time
    : null;
}

export function parseRecurrencePhrase(raw, reference) {
  if (typeof raw !== 'string' || raw.length > 300) return { status: 'unsupported' };
  let clause = normalize(raw);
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
  const timed = clause.match(/^(.+?)\s+((?:в|at)\s+.+)$/u);
  if (timed) {
    clause = timed[1];
    time = readWholeTime(timed[2], reference);
    if (!time) return { status: 'unsupported' };
  }
  const frequency = readFrequency(clause);
  if (!frequency) return { status: 'unsupported' };
  const clock = makeClock(reference);
  const isElapsed = ['minute', 'hour'].includes(frequency.unit);
  if (isElapsed && (time !== null || start)) return { status: 'unsupported' };
  const rule = {
    version: 1,
    interval: 1,
    ...frequency,
    anchor: start || clock.day,
    zone: clock.zone,
    time,
    ...(start && { start }),
    ...(until && { until }),
    ...(isElapsed && { anchorInstant: clock.instant.toISOString() }),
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
      ...parsed.candidates.flatMap((candidate) => candidate === span ? [expanded] : [candidate]),
      ...(deadline ? [deadline] : []),
    ],
  };
}

export function parseRecurringTaskInput(raw, reference) {
  const parsed = parseTaskInput(raw, reference);
  const span = parsed.candidates.find(
    (candidate) =>
      candidate.kind === 'recurrence' ||
      (candidate.kind === 'schedule' && /^через день(?:\s|$)/iu.test(candidate.text)),
  );
  if (!span) return { title: raw, consumedSpans: [] };
  const invalid = (code = 'unsupported') => ({ title: raw, consumedSpans: [], diagnostic: code });
  // An independent braced deadline is not a recurrence end date.
  let phrase = span.text;
  let deadline = null;
  const spans = [];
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
      return invalid();
    deadline = candidate.value;
    const end = span.end;
    spans.push({ start: end - braced[1].length, end });
    phrase = phrase.slice(0, -braced[0].length);
  }
  if (parsed.candidates.some((candidate) => candidate !== span)) return invalid();
  const result = parseRecurrencePhrase(phrase, reference);
  if (result.status !== 'valid') return invalid(result.status);
  spans.push({ start: span.start, end: span.start + phrase.length });
  const title = removeIntentSpans(raw, spans);
  if (!title) return invalid('empty_title');
  return {
    title,
    recurrence: result.rule,
    schedule: { day: result.first.day, time: result.first.time },
    first: result.first,
    ...(deadline && { deadline }),
    consumedSpans: spans.sort((a, b) => a.start - b.start),
  };
}
