// Derived presentation only: recurrence is authoritative, never a second string field.
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ordinals = { '-1': 'last', 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth' };
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ordinal = (day) =>
  day +
  (day % 100 >= 11 && day % 100 <= 13
    ? 'th'
    : { 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] || 'th');

export function recurrenceLabel(rule) {
  if (!rule) return '';
  const every = rule.basis === 'completion' ? 'Every!' : 'Every';
  let cadence;
  if (rule.weekdays) {
    cadence = rule.weekdays.map((day) => days[day - 1]).join(', ');
    if (rule.interval > 1) cadence = rule.interval + ' weeks on ' + cadence;
  } else if (rule.annualDates) {
    cadence = rule.annualDates
      .map((date) => months[Number(date.slice(0, 2)) - 1] + ' ' + Number(date.slice(3)))
      .join(', ');
  } else if (rule.lastMonthDay) {
    cadence = 'last day of the month';
  } else if (rule.monthDays) {
    cadence = rule.monthDays.map(ordinal).join(', ') + ' of the month';
  } else if (rule.weekdayOrdinal) {
    cadence =
      ordinals[rule.weekdayOrdinal.ordinal] +
      ' ' +
      days[rule.weekdayOrdinal.weekday - 1] +
      ' of the month';
  } else if (rule.businessOrdinal) {
    cadence = (ordinals[rule.businessOrdinal] || ordinal(rule.businessOrdinal)) + ' business day';
  } else {
    cadence = rule.interval === 1 ? rule.unit : rule.interval + ' ' + rule.unit + 's';
  }
  if (
    rule.unit === 'month' &&
    rule.interval > 1 &&
    (rule.monthDays || rule.weekdayOrdinal || rule.businessOrdinal)
  )
    cadence = rule.interval + ' months · ' + cadence;
  return (
    every +
    ' ' +
    cadence +
    (rule.time ? ' at ' + rule.time : '') +
    (rule.start ? ' from ' + rule.start : '') +
    (rule.until ? ' until ' + rule.until : '')
  );
}

export function taskRepeatLabel(data = {}) {
  return data.recurrence ? recurrenceLabel(data.recurrence) : data.repeat || '';
}
