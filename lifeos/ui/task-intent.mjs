import { calendarBounds, localDate } from './config.mjs';

const weekdayNames = {
  понедельник: 1,
  вторник: 2,
  среду: 3,
  среда: 3,
  четверг: 4,
  пятницу: 5,
  пятница: 5,
  субботу: 6,
  суббота: 6,
  воскресенье: 0,
};

export function parseDateIntent(text, today = new Date()) {
  const localKey = (date) =>
    [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  let match = text.match(/(?<![\p{L}\d])через\s+(\d+)\s+(?:день|дня|дней)(?![\p{L}\d])/iu);
  if (match) {
    const date = new Date(today);
    date.setDate(date.getDate() + Number(match[1]));
    return { phrase: match[0], date: localKey(date) };
  }
  match = text.match(/(?<![\p{L}\d])(сегодня|завтра|послезавтра)(?![\p{L}\d])/iu);
  if (match) {
    const date = new Date(today);
    date.setDate(
      date.getDate() + { сегодня: 0, завтра: 1, послезавтра: 2 }[match[1].toLowerCase()],
    );
    return { phrase: match[0], date: localKey(date) };
  }
  match = text.match(
    /(?<![\p{L}\d])(?:в\s+)?(понедельник|вторник|среду|среда|четверг|пятницу|пятница|субботу|суббота|воскресенье)(?![\p{L}\d])/iu,
  );
  if (match) {
    const date = new Date(today);
    date.setDate(
      date.getDate() + ((weekdayNames[match[1].toLowerCase()] - date.getDay() + 7) % 7 || 7),
    );
    return { phrase: match[0], date: localKey(date) };
  }
  match = text.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/u);
  if (match) {
    const [year, month, day] = match.slice(1, 4).map(Number);
    const date = new Date(year, month - 1, day, 12);
    if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day)
      return { phrase: match[0], date: localKey(date) };
    return null;
  }
  match = text.match(/(?<!\d)(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?(?!\d)/u);
  if (match) {
    const year = match[3]
      ? Number(match[3].length === 2 ? `20${match[3]}` : match[3])
      : today.getFullYear();
    const date = new Date(year, Number(match[2]) - 1, Number(match[1]), 12);
    if (date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[1]))
      return { phrase: match[0], date: localKey(date) };
  }
  return null;
}

export function parseRepeatIntent(text) {
  const match = text.match(
    /(?<![\p{L}\d])(?:ежедневно|еженедельно|каждый\s+день|каждую\s+неделю|кажд(?:ый|ую)\s+(?:понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье))(?![\p{L}\d])/iu,
  );
  return match ? match[0] : null;
}

const recognizedStatuses = new Set(['todo', 'doing', 'done', 'blocked', 'waiting', 'cancelled']);

export function parseTaskIntent(value, today = new Date()) {
  const result = { title: value };
  const removePhrase = (phrase) => {
    result.title = result.title.replace(phrase, ' ').replace(/\s+/g, ' ').trim();
  };

  const repeat = parseRepeatIntent(result.title);
  if (repeat) {
    result.repeat = repeat.toLowerCase();
    removePhrase(repeat);
  }

  const date = parseDateIntent(result.title, today);
  if (date) {
    result.due_date = date.date;
    removePhrase(date.phrase);
  }

  const labels = [];
  for (const match of result.title.matchAll(/[#@]([\p{L}\d_-]+)/gu)) {
    if (match[0][0] === '@' && recognizedStatuses.has(match[1].toLowerCase())) {
      result.status = match[1].toLowerCase();
    } else {
      labels.push(match[1]);
    }
  }
  if (labels.length) result.labels = labels.join(', ');
  result.title = result.title
    .replace(/[#@][\p{L}\d_-]+/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return result;
}

// Validate newly entered UI rules without rewriting historical stored rules.
export function isSupportedRepeat(value) {
  const repeat = String(value || '')
    .trim()
    .toLowerCase();
  if (!repeat) return true;
  if (
    /^(daily|every day|weekly|every week|ежедневно|каждый день|еженедельно|каждую неделю)$/.test(
      repeat,
    )
  )
    return true;
  const phrase = parseRepeatIntent(repeat);
  return Boolean(phrase && phrase === repeat);
}

export function nextRepeatDate(record, now = new Date()) {
  const repeat = String(record.data?.repeat || '')
    .trim()
    .toLowerCase();
  if (!repeat) return null;

  const today = calendarBounds(now).today;
  const scheduled = record.data?.due_date || localDate(record.data?.scheduled_at) || today;
  const base = scheduled < today ? today : scheduled;
  const date = new Date(base + 'T12:00:00');

  if (/^(daily|every day|ежедневно|каждый день)$/.test(repeat)) {
    date.setDate(date.getDate() + 1);
  } else if (/^(weekly|every week|еженедельно|каждую неделю)$/.test(repeat)) {
    date.setDate(date.getDate() + 7);
  } else {
    const weekday = Object.entries(weekdayNames).find(([name]) => repeat.includes(name))?.[1];
    if (weekday === undefined) return undefined;
    date.setDate(date.getDate() + ((weekday - date.getDay() + 7) % 7 || 7));
  }

  return localDate(date.toISOString());
}
