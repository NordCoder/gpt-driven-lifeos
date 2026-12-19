import { MAX_TASK_TITLE_JSON_BYTES } from '../../../../domain/task-title-limits.mjs';
import {
  addDays,
  addMonths,
  civilDay,
  dateWithoutYear,
  makeClock,
  wallInstants,
  weekday,
} from '../../../../domain/time/calendar.mjs';
import {
  alternatives,
  dayParts,
  months,
  normalizeWord,
  relativeDays,
  units,
  weekdays,
} from '../../../../domain/time/lexicon.mjs';

import { readExtendedDate } from './extended-calendar.mjs';

const boundary = '(?![\\p{L}\\p{N}_])';
const pattern = (value) => new RegExp('^' + value + boundary, 'iu');
const nextWord = 'next|следующ(?:ий|ая|ую|ее|ие|ем|ей)';
const weekdayPattern = pattern(
  '(?:(?:в|во|on)\\s+)?(?:(' + nextWord + '|this)\\s+)?(' + alternatives(weekdays) + ')',
);
const relativePattern = pattern('(' + alternatives(relativeDays) + ')');
const unitsPattern = pattern(
  '(?:через\\s+|in\\s+|\\+)(?:(\\d{1,5})\\s+)?(' + alternatives(units) + ')',
);
const monthPattern = alternatives(months);
const monthAfter = pattern('(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + monthPattern + ')(?:\\s+(\\d{4}))?');
const monthBefore = pattern(
  '(' + monthPattern + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?',
);
const timePartPattern = pattern('(?:(?:в|at|in the)\\s+)?(' + alternatives(dayParts) + ')');
const clockPattern = pattern(
  '(?:(в|at)\\s+)?(\\d{1,2})(?::(\\d{2}))?(?:\\s*(am|pm|утра|вечера|дня|ночи))?',
);
const clearPattern = pattern('(?:без даты|без срока|no date|no schedule)');
const isoPattern = /^\d{4}-\d{1,2}-\d{1,2}(?![\p{L}\d./-])/u;
const numericPattern = /^(\d{1,2})([./-])(\d{1,2})(?:\2(\d{2}|\d{4}))?(?![\p{L}\d./-])/u;

function matched(match, day, time = null, status = 'valid') {
  return { length: match[0].length, value: { day, time }, status: day ? status : 'invalid' };
}

function dateKey(year, month, day, clock) {
  return year ? civilDay(Number(year), month, day) : dateWithoutYear(month, day, clock.day);
}

function nextWeekday(clock, day, next = false) {
  const from = weekday(clock.day);
  if (!next) return addDays(clock.day, (day - from + 7) % 7);
  const start = addDays(clock.day, (-(from - clock.weekStart + 7) % 7) + 7);
  return addDays(start, (day - clock.weekStart + 7) % 7);
}

function readBasicDate(input, clock) {
  let m = input.match(unitsPattern);
  if (m) {
    const count = Number(m[1] || 1);
    const unit = units.get(normalizeWord(m[2]));
    if (count > 10_000) return matched(m, null);
    if (unit === 'hour' || unit === 'minute') {
      const elapsed = count * (unit === 'hour' ? 60 : 1) * 60_000;
      const instant = new Date(+clock.instant + elapsed);
      const local = clock.local(instant);
      return { ...matched(m, local.day, local.time), instant: instant.toISOString() };
    }
    const day =
      unit === 'month' || unit === 'year'
        ? addMonths(clock.day, count * (unit === 'year' ? 12 : 1))
        : addDays(clock.day, count * (unit === 'week' ? 7 : 1));
    return matched(m, day);
  }
  m = input.match(relativePattern);
  if (m) return matched(m, addDays(clock.day, relativeDays.get(normalizeWord(m[1]))));
  m = input.match(pattern('(?:на\\s+следующей\\s+неделе|следующая\\s+неделя|next\\s+week)'));
  if (m) return matched(m, nextWeekday(clock, clock.weekStart, true));
  m = input.match(pattern('(?:на\\s+этой\\s+неделе|эта\\s+неделя|this\\s+week)'));
  if (m) return matched(m, clock.day);
  m = input.match(
    pattern(
      '(?:(' + nextWord + ')\\s+выходные|на\\s+выходных|(?:this\\s+)?weekend|next\\s+weekend)',
    ),
  );
  if (m)
    return matched(m, nextWeekday(clock, clock.weekendStart, Boolean(m[1] || /^next/i.test(m[0]))));
  m = input.match(pattern('(?:в\\s+следующем\\s+месяце|следующий\\s+месяц|next\\s+month)'));
  if (m) return matched(m, addMonths(clock.day, 1));
  m = input.match(pattern('(?:в\\s+следующем\\s+году|следующий\\s+год|next\\s+year)'));
  if (m) return matched(m, civilDay(Number(clock.day.slice(0, 4)) + 1, 1, 1));
  m = input.match(weekdayPattern);
  if (m) {
    const next = m[1] && normalizeWord(m[1]) !== 'this';
    return matched(m, nextWeekday(clock, weekdays.get(normalizeWord(m[2])), next));
  }
  m = input.match(isoPattern);
  if (m) {
    const [year, month, day] = m[0].split('-').map(Number);
    return matched(m, civilDay(year, month, day));
  }
  m = input.match(numericPattern);
  if (m) {
    const [first, second] = [Number(m[1]), Number(m[3])];
    const [day, month] = clock.dateOrder === 'DMY' ? [first, second] : [second, first];
    const year = m[4]?.length === 2 ? '20' + m[4] : m[4];
    return matched(m, dateKey(year, month, day, clock));
  }
  m = input.match(monthAfter);
  if (m) return matched(m, dateKey(m[3], months.get(normalizeWord(m[2])), Number(m[1]), clock));
  m = input.match(monthBefore);
  if (m) return matched(m, dateKey(m[3], months.get(normalizeWord(m[1])), Number(m[2]), clock));
  return null;
}

function readTime(input) {
  const m = input.match(clockPattern);
  if (m && (m[1] || m[3] || m[4])) {
    const seconds = input.slice(m[0].length).match(/^:\d{2}(?!\d)/u);
    if (seconds) return { length: m[0].length + seconds[0].length, status: 'unsupported' };
    let hour = Number(m[2]);
    const minute = Number(m[3] || 0);
    const suffix = normalizeWord(m[4] || '');
    if (suffix) {
      if (hour < 1 || hour > 12 || minute > 59) return { length: m[0].length, status: 'invalid' };
      hour %= 12;
      if (['pm', 'вечера', 'дня'].includes(suffix)) hour += 12;
    } else if (hour > 23 || minute > 59) {
      return { length: m[0].length, status: 'invalid' };
    } else if (!m[3] && hour >= 1 && hour <= 12) {
      return { length: m[0].length, status: 'ambiguous' };
    }
    return {
      length: m[0].length,
      time: String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0'),
      status: 'valid',
    };
  }
  const part = input.match(timePartPattern);
  return part
    ? { length: part[0].length, time: dayParts.get(normalizeWord(part[1])), status: 'valid' }
    : null;
}

function readRange(input, day, clock) {
  // A range is a single atomic schedule+estimate expression. Require two
  // explicit wall times; an inverted or overnight range is not guessed.
  const range = input.match(
    /^(?:(?:с|from|в|at)\s+)?(\d{1,2}):(\d{2})\s*(?:-|–|—|до|to)\s*(\d{1,2}):(\d{2})(?![\p{L}\d:])/iu,
  );
  if (!range) return null;
  const length = range[0].length;
  const [sh, sm, eh, em] = range.slice(1).map(Number);
  const invalid = (status) => ({ length, value: { day, time: null }, status });
  if (sh > 23 || eh > 23 || sm > 59 || em > 59 || eh * 60 + em <= sh * 60 + sm)
    return invalid('invalid');
  const start = String(sh).padStart(2, '0') + ':' + String(sm).padStart(2, '0');
  const end = String(eh).padStart(2, '0') + ':' + String(em).padStart(2, '0');
  const targetDay = day || (start < clock.time ? addDays(clock.day, 1) : clock.day);
  const from = wallInstants(targetDay, start, clock);
  const to = wallInstants(targetDay, end, clock);
  if (!from.length || !to.length) return invalid('nonexistent_wall_time');
  if (from.length !== 1 || to.length !== 1) return invalid('ambiguous_wall_time');
  const durationMinutes = (Date.parse(to[0]) - Date.parse(from[0])) / 60_000;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440)
    return invalid('invalid');
  return {
    length,
    value: { day: targetDay, time: start },
    instant: from[0],
    durationMinutes,
    status: 'valid',
  };
}

function readSchedule(input, clock) {
  const clear = input.match(clearPattern);
  if (clear) return { length: clear[0].length, value: null, status: 'valid' };
  const extended = readExtendedDate(input, clock, readBasicDate);
  const date =
    extended ||
    (deferredCalendar.test(input)
      ? { length: input.length, status: 'unsupported', value: null }
      : readBasicDate(input, clock));
  if (date) {
    if (date.status !== 'valid' || date.value.time) return date;
    const space = input.slice(date.length).match(/^\s+/u)?.[0] || '';
    const tail = input.slice(date.length + space.length);
    const range = space && readRange(tail, date.value.day, clock);
    if (range) return { ...range, length: date.length + space.length + range.length };
    const time = space && readTime(tail);
    if (time) {
      const length = date.length + space.length + time.length;
      if (time.status !== 'valid') return { ...date, length, status: time.status };
      return { ...date, length, value: { ...date.value, time: time.time } };
    }
    return date;
  }
  const range = readRange(input, null, clock);
  if (range) return range;
  const time = readTime(input);
  if (!time) return null;
  const day = time.time && time.time < clock.time ? addDays(clock.day, 1) : clock.day;
  return { length: time.length, value: { day, time: time.time }, status: time.status };
}

function timeRange(input, result) {
  if (result.durationMinutes || !result.value?.time) return result;
  const tail = input.slice(result.length).match(/^\s*(?:-|–|—|до|to)\s*\d{1,2}:\d{2}(?!\d)/iu);
  return tail
    ? { ...result, length: result.length + tail[0].length, status: 'unsupported' }
    : result;
}

function checked(result, clock, kind) {
  if (result.status !== 'valid') return result;
  const value = result.value;
  if (kind === 'deadline') {
    return value?.day && !value.time
      ? { ...result, value: value.day }
      : { ...result, status: 'unsupported' };
  }
  if (value?.time && !result.instant) {
    const instants = wallInstants(value.day, value.time, clock);
    if (!instants.length) return { ...result, status: 'nonexistent_wall_time' };
    if (instants.length > 1) return { ...result, status: 'ambiguous_wall_time' };
  }
  return result;
}

// Start the email branch only at the beginning of a possible address. Retrying
// the same suffix at every letter stalls the editor on long words without '@'.
const literalPattern =
  /https?:\/\/[^\s]+|(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}|["“][^"”]*(?:["”]|$)|«[^»]*(?:»|$)|\\(?:\{[^}]*\}|[\p{L}\d_]+)|(?<![\d.])\d{1,3}\.\d{1,3}\.\d(?![\d.])/iu;

export function literalRanges(raw) {
  // URLs, emails, quoted/escaped text and dotted versions stay literal.
  // An unfinished quote protects the rest of the draft, too.
  const ranges = [];
  let offset = 0;
  while (offset < raw.length) {
    // An escape can end mid-word. Start a fresh boundary after each literal.
    const match = literalPattern.exec(raw.slice(offset));
    if (!match) break;
    const start = offset + match.index;
    offset = start + match[0].length;
    ranges.push({ start, end: offset });
  }
  return ranges;
}

// Both scanners advance left to right. Retain the next range even when a
// command jumps past several ranges or a tag overlaps an email or a URL.
export function createLiteralCursor(raw, { includeTags = false } = {}) {
  const ranges = literalRanges(raw);
  if (includeTags) {
    for (const match of raw.matchAll(/[#@%][\p{L}\d_-]+/gu)) {
      ranges.push({ start: match.index, end: match.index + match[0].length });
    }
    ranges.sort((a, b) => a.start - b.start);
  }
  let index = 0;
  return (offset) => {
    while (index < ranges.length && ranges[index].end <= offset) index++;
    return ranges[index];
  };
}

// Reserve malformed or not-yet-supported compound expressions after the
// extended grammar has had a chance to match them. Never steal the anchor.
const deferredCalendar = pattern(
  '(?:за\\s+(?:\\d{1,5}\\s+)?(?:' +
    alternatives(units) +
    ')\\s+до' +
    '|через\\s+(?:\\d{1,5}\\s+)?(?:' +
    alternatives(units) +
    ')\\s+после' +
    '|(?:in\\s+)?\\d{1,5}\\s+(?:' +
    alternatives(units) +
    ')\\s+(?:before|after)' +
    '|(?:в\\s+|on\\s+)?(?:первую|вторую|третью|четвертую|четвёртую|пятую|последнюю|первый|второй|третий|четвертый|четвёртый|пятый|последний|first|second|third|fourth|fifth|last)\\s+(?:' +
    alternatives(weekdays) +
    ')' +
    '|позже\\s+на\\s+этой\\s+неделе|later\\s+this\\s+week|через\\s+день)',
);

/** One-off temporal grammar only. Recurrence, scope and duration are later stages. */
export function parseTaskInput(raw, context) {
  if (typeof raw !== 'string' || raw.length > MAX_TASK_TITLE_JSON_BYTES)
    throw new TypeError('Task input exceeds the supported title budget');
  const clock = makeClock(context);
  const candidates = [];
  const nextLiteral = createLiteralCursor(raw, { includeTags: true });
  const push = (kind, start, result) => {
    const value = checked(result, clock, kind);
    const end = start + result.length;
    candidates.push({
      kind,
      start,
      end,
      text: raw.slice(start, end),
      status: value.status,
      value: value.value,
      ...(value.instant ? { instant: value.instant } : {}),
      ...(value.durationMinutes ? { durationMinutes: value.durationMinutes } : {}),
    });
    return end;
  };
  const recurrenceStart = pattern(
    '(?:everyday|every!?|ev!?|daily|weekly|monthly|yearly|annually|quarterly|weekdays|ежедневно|еженедельно|ежемесячно|ежегодно|ежеквартально|кажд(?:ый|ую|ое|ые)?!?|по будням)',
  );
  for (let i = 0; i < raw.length; ) {
    const protectedRange = nextLiteral(i);
    if (protectedRange && protectedRange.start <= i) {
      i = protectedRange.end;
      continue;
    }
    if (i && /[\p{L}\p{N}_.:/-]/u.test(raw[i - 1])) {
      i++;
      continue;
    }
    const rest = raw.slice(i);
    if (recurrenceStart.test(rest)) {
      // Do not steal a date from a recurrence whose lifecycle is not implemented.
      candidates.push({
        kind: 'recurrence',
        start: i,
        end: raw.length,
        text: rest,
        status: 'unsupported',
        value: null,
      });
      break;
    }
    if (rest[0] === '{') {
      const end = rest.indexOf('}');
      if (end > 0) {
        const inner = rest.slice(1, end).trim();
        const result = readSchedule(inner, clock);
        if (result) {
          i = push('deadline', i, {
            ...result,
            length: end + 1,
            status: result.length === inner.length ? result.status : 'unsupported',
          });
          continue;
        }
        i += end + 1;
        continue;
      }
    }
    const prefix = rest.match(/^(?:к|до|дедлайн|by|deadline)\s+/iu);
    if (prefix) {
      const result = readSchedule(rest.slice(prefix[0].length), clock);
      if (result) {
        i = push('deadline', i, { ...result, length: result.length + prefix[0].length });
        continue;
      }
    }
    const schedule = readSchedule(rest, clock);
    const result = schedule && timeRange(rest, schedule);
    if (result) {
      // A matched span must not reach into literal quoted text or a shortcut.
      if (!protectedRange || protectedRange.start >= i + result.length) {
        i = push('schedule', i, result);
        continue;
      }
    }
    i++;
  }
  return { raw, candidates };
}

/** Resolve per-field conflicts and remove only applied original spans. */
function equalIntentValue(kind, left, right) {
  if (kind !== 'schedule' || left === null || right === null) return left === right;
  return left?.day === right?.day && (left?.time ?? null) === (right?.time ?? null);
}

export function resolveTaskInput(
  parsed,
  { defaults = {}, manual = {}, reject, rejectedSpans = [] } = {},
) {
  const values = { schedule: null, deadline: null, ...defaults, ...manual };
  const diagnostics = [];
  const consumedSpans = [];
  let scheduleInstant;
  let estimateMinutes;
  const rejected = (candidate) =>
    (reject?.text === candidate.text && reject.kind === candidate.kind) ||
    rejectedSpans.some(
      (span) =>
        span.start === candidate.start &&
        span.end === candidate.end &&
        span.kind === candidate.kind &&
        span.text === candidate.text,
    );
  for (const kind of ['schedule', 'deadline', 'recurrence']) {
    const candidates = parsed.candidates.filter(
      (candidate) => candidate.kind === kind && !rejected(candidate),
    );
    if (!candidates.length) continue;
    const invalid = candidates.find((candidate) => candidate.status !== 'valid');
    if (invalid) {
      diagnostics.push({ code: invalid.status, kind, start: invalid.start, end: invalid.end });
      continue;
    }
    if (candidates.length > 1) {
      diagnostics.push({ code: 'ambiguous', kind });
      continue;
    }
    const candidate = candidates[0];
    if (Object.hasOwn(manual, kind) && !equalIntentValue(kind, manual[kind], candidate.value)) {
      diagnostics.push({ code: 'manual_conflict', kind });
      continue;
    }
    values[kind] = candidate.value;
    if (kind === 'schedule' && candidate.instant && !Object.hasOwn(manual, kind))
      scheduleInstant = candidate.instant;
    if (kind === 'schedule' && candidate.durationMinutes)
      estimateMinutes = candidate.durationMinutes;
    consumedSpans.push({ start: candidate.start, end: candidate.end });
  }
  const title = removeIntentSpans(parsed.raw, consumedSpans);
  if (!title) diagnostics.push({ code: 'empty_title' });
  return {
    title,
    ...values,
    ...(scheduleInstant ? { scheduleInstant } : {}),
    ...(estimateMinutes ? { estimate_minutes: estimateMinutes } : {}),
    diagnostics,
    consumedSpans,
    submitAllowed: Boolean(title),
  };
}

export function removeIntentSpans(raw, consumedSpans) {
  let title = raw;
  for (const { start, end } of [...consumedSpans].sort((a, b) => b.start - a.start)) {
    const left = title.slice(0, start).trimEnd();
    const right = title.slice(end).trimStart();
    title = left + (left && right && !/^[,.;:!?)]/u.test(right) ? ' ' : '') + right;
  }
  return title.trim();
}
