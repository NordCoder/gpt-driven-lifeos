import { MAX_TASK_TITLE_JSON_BYTES } from '../../../../domain/task-title-limits.mjs';
import { makeClock, wallInstants } from '../../../entities/task/intent/calendar.mjs';
import { readDayOfMonthField } from '../../../entities/task/intent/extended-calendar.mjs';
import { parseTaskInput, resolveTaskInput } from '../../../entities/task/intent/one-off.mjs';
import { isSupportedRepeat } from '../../../task-intent.mjs';
import {
  expandRecurrenceCandidates,
  parseRecurrencePhrase,
} from '../../../entities/task/intent/recurrence.mjs';
import { recurrenceLabel, taskRepeatLabel } from '../../../entities/task/recurrence-label.mjs';
import {
  cleanShortcutTitle,
  maskShortcuts,
  mergeTemporalAndShortcuts,
  resolveShortcuts,
  scanShortcuts,
} from '../../../entities/task/intent/shortcuts.mjs';
import { resolveScopeCommands } from './scope-intent.mjs';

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
 * Structured recurrence is authoritative. Legacy strings are preserved on
 * untouched tasks and when editing a legacy rule to another legacy cadence.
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
  manualPriority = null,
  manualStatus = null,
  manualLabels = null,
  statuses,
  knownLabels,
  scopeOptions = {},
}) {
  const clock = makeClock(reference);
  const originalSchedule = {
    at: initial.scheduled_at || '',
    hasTime: initial.scheduled_has_time === true,
  };
  const defaults = {
    schedule: localSchedule(originalSchedule, clock),
    deadline: initial.due_date || null,
    recurrence: initial.recurrence || initial.repeat || '',
  };
  const manual = {};
  if (manualSchedule !== null) manual.schedule = localSchedule(manualSchedule, clock);
  if (manualDueDate !== null) manual.deadline = manualDueDate || null;
  const originalRepeatText = taskRepeatLabel(initial);
  let manualFirst;
  let repeatError = '';
  // A recurrence entered in the date field explicitly sets the whole
  // structured rule, even when replacing a simple legacy repeat string.
  const structuredField = manualRepeat !== null && typeof manualRepeat === 'object';
  const repeatInput = structuredField ? manualRepeat.phrase : manualRepeat;
  const explicitRepeat =
    structuredField || (repeatInput !== null && repeatInput !== originalRepeatText);
  if (explicitRepeat) {
    const value = repeatInput.trim();
    if (!value) {
      manual.recurrence = '';
    } else if (
      !structuredField &&
      initial.repeat &&
      !initial.recurrence &&
      isSupportedRepeat(value)
    ) {
      // Preserve old semantics when deliberately choosing another legacy rule.
      manual.recurrence = value;
    } else {
      const result = parseRecurrencePhrase(value, reference);
      if (result.status === 'valid') {
        manual.recurrence = result.rule;
        manualFirst = result.first;
      } else {
        repeatError = 'Unsupported recurrence. Enter a complete, valid repeating schedule.';
        manual.recurrence = defaults.recurrence;
      }
    }
  }

  const parseEnabled = enabled && title.length <= MAX_TASK_TITLE_JSON_BYTES;
  const commands = parseEnabled
    ? scanShortcuts(title, { legacyLabels, statuses, knownLabels })
    : [];
  const masked = maskShortcuts(title, commands);
  let parsed = parseEnabled
    ? mergeTemporalAndShortcuts(
        title,
        expandRecurrenceCandidates(parseTaskInput(masked, reference), reference),
        commands,
      )
    : { raw: title, candidates: [] };
  if (initial.routine_id || initial.routine_date) {
    parsed = {
      ...parsed,
      candidates: parsed.candidates.map((candidate) =>
        candidate.kind === 'recurrence' ? { ...candidate, status: 'unsupported' } : candidate,
      ),
    };
    if (manualFirst) repeatError = 'Routine tasks cannot have an independent recurrence.';
  }
  // An explicit schedule clear wins over a title-derived recurrence. Existing
  // or explicitly edited rules, however, require an actual planned occurrence.
  if (manualSchedule !== null && !manualSchedule.at && !explicitRepeat && !initial.recurrence)
    manual.recurrence = initial.repeat || '';

  const active = parsed.candidates.filter(
    (candidate) => !rejectedSpans.some((span) => sameIntentSpan(span, candidate)),
  );
  const hasRange = active.some(
    (candidate) => candidate.kind === 'schedule' && candidate.durationMinutes,
  );
  const hasDuration = active.some((candidate) => candidate.kind === 'duration');
  const displayCandidates = parsed.candidates;
  if (hasRange && hasDuration) {
    // Preserve both conflicting phrases until the user chooses one.
    parsed = {
      ...parsed,
      candidates: parsed.candidates.map((candidate) =>
        active.includes(candidate) && (candidate.durationMinutes || candidate.kind === 'duration')
          ? { ...candidate, status: 'ambiguous' }
          : candidate,
      ),
    };
  }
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

  const recurrence =
    resolved.recurrence && typeof resolved.recurrence === 'object' ? resolved.recurrence : null;
  const repeat = typeof resolved.recurrence === 'string' ? resolved.recurrence : '';
  const inferredRule = applied.find((candidate) => candidate.kind === 'recurrence');
  const first = manualFirst || inferredRule?.first;
  if (first && manualSchedule === null) {
    schedule = { at: first.at, hasTime: first.hasTime };
  }
  if (recurrence && !schedule.at)
    repeatError = 'Remove the recurrence before clearing its scheduled date.';
  if (
    explicitRepeat &&
    ['done', 'completed'].includes(String(initial.status || '').toLowerCase()) &&
    (initial.recurrence || recurrence)
  )
    repeatError = 'Undo completion before editing a structured recurrence.';

  const properties = resolveShortcuts(parsed.candidates, {
    initial,
    manualPriority,
    manualStatus,
    manualLabels,
    rejectedSpans,
  });
  const scopeResult = resolveScopeCommands(parsed.candidates, { ...scopeOptions, rejectedSpans });
  const allApplied = [...applied, ...properties.applied, ...scopeResult.applied].sort(
    (a, b) => a.start - b.start,
  );
  const cleanTitle = cleanShortcutTitle(title, allApplied);
  const wasDone = ['done', 'completed'].includes(String(initial.status || '').toLowerCase());
  const isDone = ['done', 'completed'].includes(String(properties.status).toLowerCase());
  if ((recurrence || repeat || initial.recurrence || initial.repeat) && wasDone !== isDone)
    repeatError = isDone
      ? 'Complete a recurring task through its completion control.'
      : 'Undo completion through the completion control.';
  return {
    title: cleanTitle,
    titleLabels: properties.titleLabels,
    labels: properties.labels.join(', '),
    priority: properties.priority,
    status: properties.status,
    estimateMinutes: resolved.estimate_minutes ?? properties.estimateMinutes,
    submitAllowed: Boolean(cleanTitle),
    candidates: scopeResult.candidates.map((candidate) =>
      hasRange && hasDuration && (candidate.durationMinutes || candidate.kind === 'duration')
        ? displayCandidates.find((original) => sameIntentSpan(original, candidate)) || candidate
        : candidate,
    ),
    projectId: scopeResult.projectId,
    sectionId: scopeResult.sectionId,
    applied: allApplied,
    diagnostics: [
      ...resolved.diagnostics.filter(({ code }) => code !== 'empty_title'),
      ...properties.diagnostics,
      ...scopeResult.diagnostics,
      ...(!cleanTitle ? [{ code: 'empty_title' }] : []),
    ],
    dueDate: resolved.deadline || '',
    scheduledAt: schedule.at,
    hasTime: Boolean(schedule.at && schedule.hasTime),
    repeat,
    recurrence,
    repeatText: repeatInput ?? (recurrence ? recurrenceLabel(recurrence) : repeat),
    repeatError,
  };
}

/** Field mode is deliberately strict: the entire input must be understood. */
export function parseTemporalField(value, kind, reference) {
  const raw = value.trim();
  if (!raw) return { error: 'Enter a date or time.' };
  if (raw.length > 300) return { error: 'Date expression is too long.' };
  const recurrence = parseRecurrencePhrase(raw, reference);
  if (recurrence.status === 'valid') {
    if (kind === 'deadline') return { error: 'A deadline cannot repeat.' };
    return {
      repeatPhrase: raw,
      schedule: { at: recurrence.first.at, hasTime: recurrence.first.hasTime },
    };
  }
  const clock = makeClock(reference);
  const ordinal = readDayOfMonthField(raw, clock);
  const parsed = ordinal
    ? {
        candidates: [
          {
            kind: 'schedule',
            start: 0,
            end: raw.length,
            status: 'valid',
            value: { day: ordinal, time: null },
          },
        ],
      }
    : parseTaskInput(raw, reference);
  const [candidate] = parsed.candidates;
  if (
    parsed.candidates.length !== 1 ||
    candidate.start !== 0 ||
    candidate.end !== raw.length ||
    candidate.status !== 'valid' ||
    candidate.durationMinutes ||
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
  const at = candidate.instant || wallInstants(day, time || '12:00', clock)[0];
  return at
    ? { schedule: { at, hasTime: Boolean(time) } }
    : { error: 'This local date or time is unavailable.' };
}

// Date-field expressions change the entire pattern; a calendar day or time
// choice remains a one-occurrence override. Both preview and submit project
// these same overrides against the immutable editor reference.
export function temporalFieldOverrides(result, kind) {
  if (result.error) return {};
  if (kind === 'deadline') return { manualDueDate: result.dueDate };
  if (result.repeatPhrase)
    return { manualRepeat: { phrase: result.repeatPhrase }, manualSchedule: null };
  return {
    manualSchedule: result.schedule,
    ...(!result.schedule.at && { manualRepeat: '' }),
  };
}
