// Strict whole-clause grammar. No partially recognized recurrence is saved.
// The composer and explicit Repeat field use the same domain grammar.
import { firstOccurrence, validateRecurrence } from '../../../../domain/recurrence.mjs';
import {
  addDays,
  addMonths,
  makeClock,
  wallInstants,
  weekday,
} from '../../../../domain/time/calendar.mjs';
import { normalizeFrequency, readFrequency } from '../../../../domain/time/cadence.mjs';
import { dayParts, units } from '../../../../domain/time/lexicon.mjs';
import { parseTaskInput, removeIntentSpans } from './one-off.mjs';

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
  let clause = normalizeFrequency(raw)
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
