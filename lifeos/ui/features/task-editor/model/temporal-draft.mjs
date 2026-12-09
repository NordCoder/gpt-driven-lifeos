import { makeClock, wallInstants } from '../../../entities/task/intent/calendar.mjs';
import {
  literalRanges,
  parseTaskInput,
  removeIntentSpans,
  resolveTaskInput,
} from '../../../entities/task/intent/one-off.mjs';
import { isSupportedRepeat } from '../../../task-intent.mjs';

export function intentReference(
  now = new Date(),
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
) {
  return { now: now.toISOString(), zone, dateOrder: 'DMY', weekStart: 1, weekendStart: 6 };
}

export const sameIntentSpan = (a, b) =>
  a.start === b.start && a.end === b.end && a.kind === b.kind && a.text === b.text;

// Keep explicit rejections across edits outside their span. Reconsider a
// phrase only when the phrase itself is edited, not when a prefix is inserted.
export function remapRejectedSpans(previous, next, spans) {
  if (previous === next) return spans;
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix])
    prefix++;
  let suffix = 0;
  while (
    suffix < previous.length - prefix &&
    suffix < next.length - prefix &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  )
    suffix++;
  const delta = next.length - previous.length;
  return spans.flatMap((span) => {
    if (span.end <= prefix) return [span];
    if (span.start >= previous.length - suffix) {
      const shifted = { ...span, start: span.start + delta, end: span.end + delta };
      return next.slice(shifted.start, shifted.end) === span.text ? [shifted] : [];
    }
    return [];
  });
}

function localSchedule(schedule, clock) {
  if (!schedule.at) return null;
  const instant = new Date(schedule.at);
  if (!Number.isFinite(+instant)) return null;
  const { day, time } = clock.local(instant);
  return { day, time: schedule.hasTime ? time : null };
}

function appliedCandidates(parsed, resolved) {
  return parsed.candidates.filter((candidate) =>
    resolved.consumedSpans.some(
      ({ start, end }) => start === candidate.start && end === candidate.end,
    ),
  );
}

/**
 * Single projection for preview and submit. Manual overrides are independent
 * from generated values. An untouched schedule keeps its exact stored instant.
 * Only legacy repeat rules with a fully supported clause may be consumed until
 * the new recurrence lifecycle is implemented.
 */
export function resolveTemporalDraft({
  title,
  reference,
  enabled = true,
  initial = {},
  manualSchedule = null,
  manualDueDate = null,
  manualRepeat = null,
  rejectedSpans = [],
  legacyLabels = false,
}) {
  const clock = makeClock(reference);
  const originalSchedule = {
    at: initial.scheduled_at || '',
    hasTime: initial.scheduled_has_time === true,
  };
  const defaults = {
    schedule: localSchedule(originalSchedule, clock),
    deadline: initial.due_date || null,
    recurrence: initial.repeat || '',
  };
  const manual = {};
  if (manualSchedule !== null) manual.schedule = localSchedule(manualSchedule, clock);
  if (manualDueDate !== null) manual.deadline = manualDueDate || null;
  if (manualRepeat !== null) manual.recurrence = manualRepeat.trim();

  const parsed =
    enabled && title.length <= 300
      ? parseTaskInput(title, reference)
      : { raw: title, candidates: [] };
  parsed.candidates = parsed.candidates.map((candidate) => {
    if (candidate.kind !== 'recurrence') return candidate;
    const value = candidate.text.trim().toLowerCase();
    return value && isSupportedRepeat(value)
      ? { ...candidate, value, status: 'valid' }
      : candidate;
  });

  let resolved = resolveTaskInput(parsed, { defaults, manual, rejectedSpans });
  let applied = appliedCandidates(parsed, resolved);
  let schedule = manualSchedule ?? originalSchedule;
  const inferred = applied.find((candidate) => candidate.kind === 'schedule');
  if (inferred && manualSchedule === null) {
    if (resolved.schedule === null) {
      schedule = { at: '', hasTime: false };
    } else {
      const { day, time } = resolved.schedule;
      const at = resolved.scheduleInstant || wallInstants(day, time || '12:00', clock)[0];
      if (at) {
        schedule = { at, hasTime: Boolean(time) };
      } else {
        // Even a date-only value can be missing in a zone that skipped a day.
        // Never delete its words while falling back to an unrelated schedule.
        resolved = resolveTaskInput(parsed, {
          defaults,
          manual,
          rejectedSpans: [...rejectedSpans, inferred],
        });
        resolved.diagnostics.push({ code: 'nonexistent_wall_time', kind: 'schedule' });
        applied = appliedCandidates(parsed, resolved);
      }
    }
  }

  const labels = legacyLabels ? legacyHashLabels(resolved.title) : { title: resolved.title, labels: [] };
  return {
    title: labels.title,
    titleLabels: labels.labels,
    submitAllowed: Boolean(labels.title),
    candidates: parsed.candidates,
    applied,
    diagnostics: resolved.diagnostics,
    dueDate: resolved.deadline || '',
    scheduledAt: schedule.at,
    hasTime: Boolean(schedule.at && schedule.hasTime),
    repeat: resolved.recurrence || '',
  };
}

function legacyHashLabels(title) {
  const ranges = literalRanges(title);
  const tokens = [...title.matchAll(/(?<![\p{L}\p{N}_])#([\p{L}\d_-]+)/gu)].filter(
    (match) =>
      !ranges.some(
        (range) => range.start < match.index + match[0].length && range.end > match.index,
      ),
  );
  return {
    title: removeIntentSpans(
      title,
      tokens.map((match) => ({ start: match.index, end: match.index + match[0].length })),
    ),
    labels: [...new Set(tokens.map((match) => match[1]))],
  };
}

/** Field mode is deliberately strict: the entire input must be understood. */
export function parseTemporalField(value, kind, reference) {
  const raw = value.trim();
  if (!raw) return { error: 'Enter a date or time.' };
  if (raw.length > 300) return { error: 'Date expression is too long.' };
  const parsed = parseTaskInput(raw, reference);
  const [candidate] = parsed.candidates;
  if (
    parsed.candidates.length !== 1 ||
    candidate.start !== 0 ||
    candidate.end !== raw.length ||
    candidate.status !== 'valid' ||
    candidate.kind === 'recurrence'
  )
    return { error: 'Enter one supported, unambiguous date or time.' };
  const selected = candidate.value;
  if (kind === 'deadline') {
    if (candidate.kind === 'deadline') return { dueDate: selected };
    if (selected === null || (selected.day && !selected.time))
      return { dueDate: selected?.day || '' };
    return { error: 'A deadline contains a date, not a time.' };
  }
  if (candidate.kind !== 'schedule') return { error: 'Use a scheduled date or time.' };
  if (selected === null) return { schedule: { at: '', hasTime: false } };
  const { day, time } = selected;
  const at = candidate.instant || wallInstants(day, time || '12:00', makeClock(reference))[0];
  return at
    ? { schedule: { at, hasTime: Boolean(time) } }
    : { error: 'This local date or time is unavailable.' };
}
