import { parseTaskInput } from '../../entities/task/intent/one-off.mjs';
import { parseRecurrencePhrase } from '../../entities/task/intent/recurrence.mjs';
import { makeClock, wallInstants } from '../../entities/task/intent/calendar.mjs';
import { isMonthly } from '../../../domain/finance.mjs';

const aliases = {
  RUB: ['₽', 'рублей', 'рубля', 'рубль', 'руб.', 'руб', 'р.', 'р', 'rub', 'rur'],
  USD: ['$', 'долларов', 'доллара', 'доллар', 'долл', 'usd'],
  EUR: ['€', 'евро', 'eur'],
  GBP: ['£', 'gbp', 'фунтов', 'фунта', 'фунт'],
  KZT: ['₸', 'тенге', 'kzt'],
  CNY: ['юань', 'юаня', 'юаней', 'cny'],
  JPY: ['¥', 'jpy'],
  BYN: ['byn'],
  TRY: ['₺', 'try', 'лир'],
  AED: ['aed'],
  GEL: ['₾', 'gel', 'лари'],
};
const codes = new Map(
  Object.entries(aliases).flatMap(([code, words]) => words.map((word) => [word, code])),
);
const unit = [...codes.keys()]
  .sort((a, b) => b.length - a.length)
  .map((x) => x.replace(/[.$]/g, '\\$&'))
  .join('|');
const money = new RegExp(
  String.raw`(?<![\p{L}\d.,:/+−-])(?:(${unit})[ \u00a0]*)?((?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d+)?)(?:[ \u00a0]*(${unit}))?(?![\p{L}\d]|[.,:/-]\d)`,
  'giu',
);

function amountIn(text) {
  const numbers = [...text.matchAll(money)];
  const explicit = numbers.filter((m) => m[1] || m[3]);
  const matches = explicit.length ? explicit : numbers;
  if (matches.length !== 1) return null;
  const [raw, before, value, after] = matches[0];
  const code = (x) => codes.get(x?.toLowerCase());
  if (before && after && code(before) !== code(after)) return null;
  const index = matches[0].index;
  return {
    amount: value.replace(/\s/g, ''),
    currency: code(before || after),
    title: (text.slice(0, index) + ' ' + text.slice(index + raw.length))
      .trim()
      .replace(/\s+/gu, ' '),
  };
}

// Claim recurrence tokens before looking for an amount. The interval, day of
// month and end date must never turn into a payment.
function cadence(phrase) {
  return phrase
    .replace(/^раз в (?:одну )?неделю$/iu, 'weekly')
    .replace(/^раз в (день|месяц|год)$/iu, 'каждый $1')
    .replace(/^раз в (\d+) /iu, 'каждые $1 ')
    .replace(/^каждый месяц (\d{1,2}) числа$/iu, 'каждое $1 число');
}

// The task parser reserves everything after the first repeat keyword. In
// finance a price and a description may also follow a complete schedule.
function splitSchedule(tail, reference) {
  const full = parseRecurrencePhrase(cadence(tail), reference);
  if (full.status === 'valid') return { parsed: full, rest: '' };
  const boundaries = [...tail.matchAll(/\s+/gu)].slice(0, 16);
  for (const boundary of boundaries.reverse()) {
    const rest = tail.slice(boundary.index).trim();
    // Never truncate a malformed date/time qualifier to a simpler rule.
    if (
      /^(?:(?:в|до|с|по|на|at|until|from|starting|for|on)\s|\d+\s+(?:числ|дн|недел|месяц|год|лет|раз))/iu.test(
        rest,
      )
    )
      continue;
    if (!amountIn(rest)) continue;
    const parsed = parseRecurrencePhrase(cadence(tail.slice(0, boundary.index)), reference);
    if (parsed.status === 'valid') return { parsed, rest };
  }
  return { parsed: full, rest: '' };
}

export function financeIntent(text, reference, recurring) {
  let title = text.trim(),
    rule = null,
    issue = '';
  if (recurring && title && title.length <= 300) {
    const candidate = parseTaskInput(title, reference).candidates.find(
      (c) => c.kind === 'recurrence' || /^через день(?:\s|$)/iu.test(c.text),
    );
    const start = candidate?.start ?? title.search(/(?<!\S)раз в (?:день|неделю|месяц|год|\d+ )/iu);
    if (start >= 0) {
      const head = title.slice(0, start).trim();
      const tail = title.slice(start);
      const { parsed, rest } = splitSchedule(tail, reference);
      if (parsed.status === 'valid' && parsed.rule.basis === 'scheduled') {
        rule = parsed.rule;
        title = [head, rest].filter(Boolean).join(' ');
      } else {
        issue = 'Check the repeat phrase or choose a schedule.';
        title = head;
      }
    }
  }
  const amount = amountIn(title);
  return {
    title: amount?.title ?? title,
    literalTitle: title,
    amount: amount?.amount,
    currency: amount?.currency,
    rule,
    issue,
  };
}

export function financeDraft({ title, data, initial, editing, manual, phrase, reference }) {
  const recurring = isMonthly(data.plan_type);
  const parsed = financeIntent(title, reference, recurring);
  const values = { ...data };
  if (parsed.amount && !manual.amount_minor) values.amount_minor = parsed.amount;
  if (parsed.currency && !manual.currency) values.currency = parsed.currency;
  let issue = parsed.issue;
  if (recurring) {
    let rule = parsed.rule || initial.recurrence;
    if (phrase !== null) {
      const result = parseRecurrencePhrase(cadence(phrase.trim()), reference);
      if (result.status === 'valid' && result.rule.basis === 'scheduled') {
        rule = result.rule;
        issue = '';
      } else issue = 'Enter a valid repeat schedule.';
    }
    if (rule) {
      const date = manual.date || (editing && !rule.start) ? data.date : rule.anchor;
      if (date && date !== rule.anchor) {
        rule = { ...rule, anchor: date, ...(rule.start && { start: date }) };
        if (rule.anchorInstant) {
          const clock = makeClock({ now: rule.anchorInstant, zone: rule.zone });
          const [instant] = wallInstants(date, clock.time, clock);
          if (instant) rule.anchorInstant = instant;
          else issue = 'Choose another start date.';
        }
      }
      values.recurrence = rule;
      values.date = date;
      if (rule.until && date > rule.until) issue = 'Start date is after the end of the schedule.';
    }
  } else if (initial.recurrence) values.recurrence = null;
  // Once an explicit amount is entered, a bare number in the description
  // can be an address, model or account label.
  const literal = manual.amount_minor && parsed.amount && !parsed.currency && parsed.title;
  return { values, issue, name: literal ? parsed.literalTitle : parsed.title };
}
