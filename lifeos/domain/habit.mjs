const shape = (obj, keys) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length &&
  keys.every((key) => Object.hasOwn(obj, key));
const positive = (value) => Number.isInteger(value) && value >= 1 && value <= 9999;
export function validHabit(habit, validDate) {
  if (
    !shape(habit, ['cue', 'rules', 'months']) ||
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
