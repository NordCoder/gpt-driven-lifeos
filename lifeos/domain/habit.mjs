import { makeClock, wallInstants, addDays } from '../ui/entities/task/intent/calendar.mjs';

function validReminder(reminder) {
  if (!shape(reminder,['time','zone']) || typeof reminder.time!=='string' ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminder.time) ||
      typeof reminder.zone!=='string' || reminder.zone.length>100) return false;
  try {
    makeClock({now:'2026-01-01T00:00:00Z',zone:reminder.zone});
    return true;
  } catch {return false;}
}

// Use the original local time zone even when the owner travels. A repeated
// local hour fires once. A missing wall time has no occurrence that day.
export function habitReminderWindow(habits, now, { due, upcoming }) {
  const clocks = new Map();
  const occurrences = new Map();
  const cutoff = now - 900;
  for (const habit of habits) {
    const { time, zone } = habit.reminder;
    if (!clocks.has(zone)) {
      const clock = makeClock({ now: now * 1000, zone });
      // Only include yesterday when the catch-up interval crosses midnight.
      const days = new Set([clock.local(new Date(cutoff * 1000)).day, clock.day, addDays(clock.day, 1)]);
      clocks.set(zone, { clock, days });
    }
    const { clock, days } = clocks.get(zone);
    for (const day of days) {
      const state = habitDay(habit, day);
      if (!state.planned || state.done) continue;
      const key = zone + '/' + day + '/' + time;
      if (!occurrences.has(key)) {
        const [instant] = wallInstants(day, time, clock);
        occurrences.set(key, instant ? Date.parse(instant) / 1000 : null);
      }
      const at = occurrences.get(key);
      if (at === null || at <= cutoff) continue;
      if (at <= now) due = Math.max(due ?? at, at);
      else {
        upcoming = Math.min(upcoming ?? at, at);
        break;
      }
    }
  }
  return { now, due, upcoming };
}

const shape = (obj, keys) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length &&
  keys.every((key) => Object.hasOwn(obj, key));
const positive = (value) => Number.isInteger(value) && value >= 1 && value <= 9999;
export function validHabit(habit, validDate) {
  if (
    !shape(habit, ['cue', 'rules', 'months', ...(habit?.reminder ? ['reminder'] : [])]) ||
    (habit.reminder && !validReminder(habit.reminder)) ||
    typeof habit.cue !== 'string' ||
    habit.cue.length > 240
  )
    return false;
  const { rules, months } = habit;
  if (
    !Array.isArray(rules) ||
    !rules.length ||
    rules.length > 120 ||
    !rules.every(
      (rule, i) =>
        shape(rule, ['from', 'days', 'target']) &&
        validDate(rule.from) &&
        (!i || rules[i - 1].from < rule.from) &&
        positive(rule.target) &&
        positive(rule.days) &&
        rule.days <= 127,
    )
  )
    return false;
  if (!months || typeof months !== 'object' || Array.isArray(months)) return false;
  return Object.entries(months).every(
    ([month, values]) =>
      validDate(month + '-01') &&
      Array.isArray(values) &&
      values.length > 0 &&
      values.length <= 31 &&
      values.every((value, i) => {
        const day = month + '-' + String(i + 1).padStart(2, '0');
        return value === 0 || (positive(value) && day >= rules[0].from && validDate(day));
      }),
  );
}

export const newHabit = (from) => ({
  cue: '',
  rules: [{ from, days: 127, target: 1 }],
  months: {},
});
export function changeSchedule(habit, from, changes) {
  const last = habit.rules.at(-1);
  if (from < last.from) return habit;
  const rules = from === last.from ? habit.rules.slice(0, -1) : habit.rules;
  return { ...habit, rules: [...rules, { ...last, ...changes, from }] };
}

export function habitDay(habit, day) {
  const rule = habit.rules.findLast((item) => item.from <= day);
  const weekday = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const count = habit.months[day.slice(0, 7)]?.[Number(day.slice(8)) - 1] ?? 0;
  return {
    count,
    planned: Boolean(rule?.days & (1 << weekday)),
    target: rule?.target ?? 1,
    done: Boolean(rule && count >= rule.target),
  };
}

export function setCount(habit, day, value) {
  const key = day.slice(0, 7);
  const values = [...(habit.months[key] || [])];
  const index = Number(day.slice(8)) - 1;
  while (values.length <= index) values.push(0);
  values[index] = value;
  while (values.length && values.at(-1) === 0) values.pop();
  const months = { ...habit.months };
  if (values.length) months[key] = values;
  else delete months[key];
  return { ...habit, months };
}
