// Explicit task commands. Keep source offsets and leave unsupported tokens literal.
// #project: is explicit; existing # labels retain their historical behavior.
import { literalRanges, removeIntentSpans } from './one-off.mjs';

const priorities = { p1: 'urgent', p2: 'high', p3: 'normal', p4: 'low' };
const defaultStatuses = ['todo', 'doing', 'done', 'blocked', 'waiting', 'cancelled'];
const normalize = (value) => value.toLowerCase();
const boundary = '(?![\\p{L}\\p{N}_-])';
const match = (source) => new RegExp('^(?:' + source + ')' + boundary, 'iu');
const tokenPattern = /^(?:([#%@])([\p{L}\d_-]+)|([#%@])"([^"\r\n]+)")/u;
const priorityPattern = match('p[1-4]');
// Do not consume a prefix of a filesystem path or a dotted filename.
const scopePattern = /^(#project:|\/)("[^"\r\n]+"|[\p{L}\d_-]+)(?=$|[\s,;!?)]|\.(?=\s|$))/iu;
const durationPattern = match(
  '(?:for|на)\\s+(?:(\\d{1,4})\\s*(?:hours?|hrs?|h|час(?:а|ов)?)' +
    '(?:\\s*(\\d{1,4})\\s*(?:minutes?|mins?|m|минут(?:у|ы)?))?' +
    '|(\\d{1,4})\\s*(?:minutes?|mins?|m|минут(?:у|ы)?))',
);
const reminderPattern = /^!\s*\d{1,2}:\d{2}(?![\d:])/u;
const assigneePattern = /^\+[\p{L}][\p{L}\d_-]*/u;
const overlap = (left, right) => left.start < right.end && right.start < left.end;
const list = (value) =>
  String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export function scanShortcuts(
  raw,
  { legacyLabels = false, statuses = defaultStatuses, knownLabels = [] } = {},
) {
  const ranges = literalRanges(raw);
  const candidates = [];
  const push = (kind, start, text, value, status = 'valid') => {
    candidates.push({ kind, start, end: start + text.length, text, value, status });
    return start + text.length;
  };
  for (let i = 0; i < raw.length; ) {
    const range = ranges.find((item) => item.start <= i && item.end > i);
    if (range) {
      i = range.end;
      continue;
    }
    if (i && !/[\s(]/u.test(raw[i - 1])) {
      i++;
      continue;
    }
    const rest = raw.slice(i);
    const scope = rest.match(scopePattern);
    if (scope) {
      const kind = scope[1] === '/' ? 'section' : 'project';
      const name = scope[2].replace(/^"|"$/gu, '');
      i = push(kind, i, scope[0], name);
      continue;
    }
    // Never consume an unfinished explicit project as a legacy #project label.
    if (/^#project:/iu.test(rest)) {
      i = push('project', i, rest, null, 'unsupported');
      break;
    }
    const token = rest.match(tokenPattern);
    if (token) {
      const symbol = token[1] || token[3];
      const name = token[2] || token[4];
      // # stays a legacy label command only on surfaces where it already was.
      if ((symbol === '%' || (symbol === '#' && legacyLabels)) && !name.includes(',')) {
        i = push('label', i, token[0], name, name.length <= 1000 ? 'valid' : 'invalid');
        continue;
      }
      if (symbol === '@') {
        const statusMatches = statuses.filter((value) => normalize(value) === normalize(name));
        const labelMatches = knownLabels.filter((value) => normalize(value) === normalize(name));
        if (statusMatches.length + labelMatches.length === 1) {
          i = statusMatches.length
            ? push('status', i, token[0], statusMatches[0])
            : push('label', i, token[0], labelMatches[0]);
          continue;
        }
        if (statusMatches.length + labelMatches.length > 1) {
          i = push('status', i, token[0], null, 'ambiguous');
          continue;
        }
      }
      // An unknown @ or legacy-disabled # is still literal, not a date.
      i += token[0].length;
      continue;
    }
    const priority = rest.match(priorityPattern);
    if (priority) {
      i = push('priority', i, priority[0], priorities[normalize(priority[0])]);
      continue;
    }
    const duration = rest.match(durationPattern);
    if (duration) {
      const minutes = Number(duration[1] || 0) * 60 + Number(duration[2] || duration[3] || 0);
      const invalid =
        minutes < 1 ||
        minutes > 1440 ||
        (duration[1] && Number(duration[2]) >= 60) ||
        /^\s*\d/u.test(rest.slice(duration[0].length));
      i = push('duration', i, duration[0], minutes, invalid ? 'invalid' : 'valid');
      continue;
    }
    const reminder = rest.match(reminderPattern);
    if (reminder) {
      i = push('reminder', i, reminder[0], null, 'unsupported_reminder');
      continue;
    }
    const assignee = rest.match(assigneePattern);
    if (assignee) {
      i = push('assignee', i, assignee[0], null, 'unsupported_assignee');
      continue;
    }
    i++;
  }
  return candidates;
}

export function maskShortcuts(raw, candidates) {
  let masked = raw;
  for (const { start, end } of [...candidates].sort((a, b) => b.start - a.start))
    masked = masked.slice(0, start) + ' '.repeat(end - start) + masked.slice(end);
  return masked.trimEnd();
}

export function mergeTemporalAndShortcuts(raw, temporal, shortcuts) {
  // A command inserted inside a multi-word calendar phrase cannot be used to
  // fabricate a valid date by joining the remaining pieces.
  const temporalCandidates = temporal.candidates.map((candidate) => {
    const text = raw.slice(candidate.start, candidate.end);
    return shortcuts.some((command) => overlap(candidate, command))
      ? { ...candidate, text, status: 'unsupported' }
      : { ...candidate, text };
  });
  return {
    raw,
    candidates: [
      ...temporalCandidates,
      ...shortcuts.filter(
        (command) => !temporalCandidates.some((candidate) => overlap(candidate, command)),
      ),
    ].sort((a, b) => a.start - b.start),
  };
}

export function resolveShortcuts(
  candidates,
  {
    initial = {},
    manualPriority = null,
    manualStatus = null,
    manualLabels = null,
    rejectedSpans = [],
  } = {},
) {
  const priority = manualPriority ?? initial.priority ?? 'normal';
  const status = manualStatus ?? initial.status ?? 'todo';
  const labels = list(manualLabels ?? initial.labels);
  const values = { priority, status, labels, estimateMinutes: initial.estimate_minutes ?? null };
  const diagnostics = [];
  const applied = [];
  const titleLabels = [];
  const active = candidates.filter(
    (candidate) =>
      !rejectedSpans.some(
        (span) =>
          span.kind === candidate.kind &&
          span.start === candidate.start &&
          span.end === candidate.end &&
          span.text === candidate.text,
      ),
  );
  for (const kind of ['priority', 'status', 'label', 'duration', 'reminder', 'assignee']) {
    const group = active.filter((candidate) => candidate.kind === kind);
    const invalid = group.filter((candidate) => candidate.status !== 'valid');
    diagnostics.push(
      ...invalid.map(({ status: code, start, end }) => ({ code, kind, start, end })),
    );
    if (invalid.length && kind !== 'label') continue;
    const valid = group.filter((candidate) => candidate.status === 'valid');
    if (!valid.length) continue;
    if (kind !== 'label' && valid.length > 1) {
      diagnostics.push({ code: 'ambiguous', kind });
      continue;
    }
    for (const candidate of valid) {
      const value = candidate.value;
      if (
        (kind === 'priority' && manualPriority !== null && value !== priority) ||
        (kind === 'status' && manualStatus !== null && value !== status) ||
        (kind === 'label' && manualLabels !== null && !labels.includes(value))
      ) {
        diagnostics.push({ code: 'manual_conflict', kind });
        continue;
      }
      if (kind === 'label') {
        const combined = [...new Set([...values.labels, value])];
        if (combined.join(', ').length > 1000) {
          diagnostics.push({ code: 'invalid', kind });
          continue;
        }
        values.labels = combined;
        titleLabels.push(value);
      } else if (kind === 'duration') values.estimateMinutes = value;
      else values[kind] = value;
      applied.push(candidate);
    }
  }
  return { ...values, titleLabels: [...new Set(titleLabels)], diagnostics, applied };
}

export function cleanShortcutTitle(raw, applied) {
  return removeIntentSpans(raw, applied);
}
