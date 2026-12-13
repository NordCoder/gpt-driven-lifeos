import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  firstOccurrence,
  nextOccurrence,
  recurrenceSchedulePatch,
  validateRecurrence,
} from './domain/recurrence.mjs';
import { parseRecurrencePhrase, parseRecurringTaskInput } from './ui/entities/task/intent/recurrence.mjs';

const fixture = JSON.parse(readFileSync(new URL('../docs/development/smart-quick-add-cases.json', import.meta.url), 'utf8'));
const reference = fixture.reference;
const ruleFor = (phrase, context = reference) => {
  const parsed = parseRecurrencePhrase(phrase, context);
  assert.equal(parsed.status, 'valid', JSON.stringify(parsed));
  return parsed.rule;
};

for (const item of fixture.cases.filter(({ phase }) => phase === 'C3')) {
  test(item.id + ': ' + item.input, () => {
    const actual = parseRecurringTaskInput(item.input, reference);
    for (const [key, expected] of Object.entries(item.expected)) {
      if (key === 'recurrence') {
        for (const [field, value] of Object.entries(expected)) assert.deepEqual(actual.recurrence?.[field], value);
        assert.equal(validateRecurrence(actual.recurrence), true);
      } else {
        assert.deepEqual(actual[key], expected, key);
      }
    }
  });
}

const next = (rule, currentAt, completedAt = currentAt) => nextOccurrence(rule, { currentAt, completedAt });
const instant = (day, time = '10:00') => day + 'T' + time + ':00Z';

test('fixed interval keeps its anchor after late completion rather than drifting', () => {
  const rule = ruleFor('every 3 days');
  assert.equal(next(rule, instant('2026-12-09'), instant('2026-12-13')).day, '2026-12-15');
  assert.equal(next(rule, instant('2026-12-15'), instant('2026-12-14')).day, '2026-12-18');
});

test('completion-relative interval anchors to actual completion', () => {
  const rule = ruleFor('every! 3 days');
  assert.equal(next(rule, instant('2026-12-09'), instant('2026-12-13')).day, '2026-12-16');
});

test('weekly weekday set advances across the week without a catch-up storm', () => {
  const rule = ruleFor('every mon, wed, fri');
  assert.equal(next(rule, instant('2026-12-09')).day, '2026-12-11');
  assert.equal(next(rule, instant('2026-12-09'), instant('2027-01-02')).day, '2027-01-04');
});

test('month interval clamps to short month and returns to original anchor', () => {
  const rule = ruleFor('monthly', { ...reference, now: '2027-01-31T12:00:00+02:00' });
  assert.equal(next(rule, instant('2027-01-31')).day, '2027-02-28');
  assert.equal(next(rule, instant('2027-02-28')).day, '2027-03-31');
});

test('explicit 31st skips absent days rather than clamping', () => {
  const rule = ruleFor('каждое 31-е число');
  assert.equal(next(rule, instant('2027-01-31')).day, '2027-03-31');
});

test('annual leap-day anchor returns to leap day', () => {
  const rule = ruleFor('yearly', { ...reference, now: '2028-02-29T12:00:00+02:00' });
  assert.equal(next(rule, instant('2028-02-29')).day, '2029-02-28');
  assert.equal(next(rule, instant('2031-02-28')).day, '2032-02-29');
});

test('monthly ordinal and last business day evaluate actual calendar', () => {
  const rule = ruleFor('every last Friday of the month');
  assert.equal(firstOccurrence(rule, reference.now).day, '2026-12-25');
  assert.equal(next(rule, instant('2026-12-25')).day, '2027-01-29');
  const business = ruleFor('every last business day');
  assert.equal(next(business, instant('2026-12-31')).day, '2027-01-29');
});

test('bounded recurrence includes final day then exhausts without a successor', () => {
  const rule = ruleFor('каждый день с 15 декабря до 20 декабря');
  assert.equal(firstOccurrence(rule, reference.now).day, '2026-12-15');
  assert.equal(next(rule, instant('2026-12-19')).day, '2026-12-20');
  assert.deepEqual(next(rule, instant('2026-12-20')), { status: 'exhausted' });
});

test('timed calendar recurrence preserves wall clock across DST', () => {
  const rule = ruleFor('every day at 9am', { ...reference, now: '2027-03-27T08:00:00+02:00' });
  const first = firstOccurrence(rule, '2027-03-27T08:00:00+02:00');
  assert.equal(first.at, '2027-03-27T07:00:00.000Z');
  assert.equal(next(rule, first.at).at, '2027-03-28T06:00:00.000Z');
});

test('DST gaps and folds are recoverable invalid states, not exhausted rules', () => {
  const spring = ruleFor('every day at 03:30', { ...reference, now: '2027-03-27T01:00:00+02:00' });
  assert.deepEqual(next(spring, '2027-03-27T01:30:00Z'), { status: 'invalid', code: 'nonexistent_wall_time' });
  const autumn = ruleFor('every day at 03:30', { ...reference, now: '2027-10-30T01:00:00+03:00' });
  assert.deepEqual(next(autumn, '2027-10-30T00:30:00Z'), { status: 'invalid', code: 'ambiguous_wall_time' });
});

test('elapsed recurrence advances real instants across DST and skips missed intervals', () => {
  const rule = ruleFor('every 4 hours', { ...reference, now: '2027-03-28T01:30:00+02:00' });
  const first = firstOccurrence(rule, rule.anchorInstant);
  assert.equal(next(rule, first.at).at, '2027-03-28T03:30:00.000Z');
  assert.equal(next(rule, first.at, '2027-03-28T08:00:00Z').at, '2027-03-28T11:30:00.000Z');
});

test('completion-relative elapsed rule uses captured completion instant', () => {
  const rule = ruleFor('every! 4 hours');
  assert.equal(next(rule, reference.now, '2026-12-09T15:22:13Z').at, '2026-12-09T19:22:13.000Z');
});

test('new recurrence patches only planned schedule; fixed deadline does not drift', () => {
  const rule = ruleFor('daily');
  const current = { due_date: '2026-12-31', scheduled_at: instant('2026-12-09'), scheduled_has_time: false };
  const result = { ...current, ...recurrenceSchedulePatch(next(rule, current.scheduled_at)) };
  assert.equal(result.due_date, '2026-12-31');
  assert.equal(result.scheduled_at, '2026-12-10T10:00:00.000Z');
  assert.equal(result.scheduled_has_time, false);
});

test('invalid and contradictory rules do not fall back to daily recurrence', () => {
  for (const phrase of ['every 0 days', 'every 99999 days', 'every! mon and fri', 'every 31st and 32nd of the month', 'every day from 20 декабря until 15 декабря', 'every day at 25:00'])
    assert.notEqual(parseRecurrencePhrase(phrase, reference).status, 'valid', phrase);
  const rule = ruleFor('daily');
  assert.equal(validateRecurrence({ ...rule, version: 2 }), false);
  assert.equal(validateRecurrence({ ...rule, interval: 0 }), false);
  assert.equal(validateRecurrence({ ...rule, zone: 'Not/AZone' }), false);
  assert.equal(validateRecurrence({ ...rule, weekdays: [1] }), false);
  assert.equal(validateRecurrence({ ...rule, arbitrary: true }), false);
  assert.deepEqual(next({ ...rule, version: 2 }, reference.now), { status: 'invalid', code: 'invalid_rule_or_reference' });
});

test('input is stable and quoted recurrence stays literal', () => {
  const raw = 'Read "every day"';
  assert.deepEqual(parseRecurringTaskInput(raw, reference), { title: raw, consumedSpans: [] });
  const parsed = parseRecurringTaskInput('Call every day', reference);
  assert.deepEqual(parseRecurringTaskInput('Call every day', reference), parsed);
});

test('wall-clock parsing is independent of the draft day DST gap', () => {
  const result = parseRecurrencePhrase('every day at 03:30 from 2027-03-29', {
    ...reference, now: '2027-03-28T01:00:00+02:00',
  });
  assert.equal(result.status, 'valid');
  assert.equal(result.first.at, '2027-03-29T00:30:00.000Z');
});

test('one parser handles a deadline on either side of the recurrence', () => {
  const before = parseRecurringTaskInput('Call {31 декабря} every 3 days', reference);
  const after = parseRecurringTaskInput('Call every 3 days {31 декабря}', reference);
  assert.equal(before.title, 'Call');
  assert.equal(before.deadline, after.deadline);
  assert.deepEqual(before.recurrence, after.recurrence);
});

test('annual and weekday aliases are recognized in titles', () => {
  assert.equal(parseRecurringTaskInput('Call annually', reference).recurrence.unit, 'year');
  assert.deepEqual(parseRecurringTaskInput('Call weekdays', reference).recurrence.weekdays, [1,2,3,4,5]);
});

test('Todoist-style clauses share one strict grammar in RU and EN', () => {
  for (const [phrase, expected, day] of [
    ['ev 2, 15, 27', {monthDays:[2,15,27]}, '2026-12-15'],
    ['кажд 14 янв, 14 апр', {annualDates:['01-14','04-14']}, '2027-01-14'],
    ['every July 19', {annualDates:['07-19']}, '2027-07-19'],
    ['every other fri', {interval:2,weekdays:[5]}, '2026-12-18'],
    ['каждую вторую пт', {interval:2,weekdays:[5]}, '2026-12-18'],
    ['every 3rd Tuesday', {weekdayOrdinal:{weekday:2,ordinal:3}}, '2026-12-15'],
    ['каждую 3 пятницу', {weekdayOrdinal:{weekday:5,ordinal:3}}, '2026-12-18'],
    ['every last day of the month', {lastMonthDay:true}, '2026-12-31'],
    ['every 15th workday', {businessOrdinal:15}, '2026-12-21'],
    ['every workday', {weekdays:[1,2,3,4,5]}, '2026-12-09'],
    ['ежеквартально', {unit:'month',interval:3}, '2026-12-09'],
    ['every day starting 15 December ending 20 December', {start:'2026-12-15',until:'2026-12-20'}, '2026-12-15'],
    ['каждый день начиная с 15 декабря', {start:'2026-12-15'}, '2026-12-15'],
    ['every fri 7pm', {weekdays:[5],time:'19:00'}, '2026-12-11'],
  ]) {
    const result = parseRecurringTaskInput('Call ' + phrase, reference);
    assert.equal(result.title,'Call',phrase);
    assert.equal(result.schedule.day,day,phrase);
    for(const [key,value] of Object.entries(expected)) assert.deepEqual(result.recurrence[key],value,phrase);
    assert.equal(validateRecurrence(result.recurrence),true,phrase);
  }
});

test('new selectors advance across month and year boundaries without drifting', () => {
  const annual=ruleFor('every Feb 29, Dec 31');
  assert.equal(next(annual,instant('2026-12-31')).day,'2027-12-31');
  assert.equal(next(annual,instant('2027-12-31')).day,'2028-02-29');
  const end=ruleFor('every last day of the month');
  assert.equal(next(end,instant('2027-01-31')).day,'2027-02-28');
  assert.equal(next(end,instant('2027-02-28')).day,'2027-03-31');
  const workday=ruleFor('every 23rd workday');
  const first=firstOccurrence(workday,reference.now);
  assert.equal(first.status,'next');
  assert.equal(weekdayCount(first.day),23);
  const alternating=ruleFor('every other fri');
  assert.equal(next(alternating,instant('2026-12-18')).day,'2027-01-01');
  function weekdayCount(day) {
    const d=new Date(day+'T00:00:00Z');
    let count=0;
    for(let i=1;i<=d.getUTCDate();i++){
      const n=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),i)).getUTCDay();
      if(n>=1&&n<=5) count++;
    }
    return count;
  }
});

test('elapsed recurrence can start from an explicit wall time', () => {
  const result=parseRecurrencePhrase('every 12 hours starting at 9pm',reference);
  assert.equal(result.status,'valid');
  assert.equal(result.first.at,'2026-12-09T19:00:00.000Z');
  assert.equal(next(result.rule,result.first.at).at,'2026-12-10T07:00:00.000Z');
});

test('new selectors reject malformed or contradictory combinations', () => {
  for(const phrase of ['every Feb 30','every 24th workday','every 0','every 32','every! July 19','every mon at 8pm, tue at 9pm'])
    assert.notEqual(parseRecurrencePhrase(phrase,reference).status,'valid',phrase);
  const annual=ruleFor('every July 19');
  assert.equal(validateRecurrence({...annual,annualDates:['07-19','07-19']}),false);
  assert.equal(validateRecurrence({...annual,annualDates:['02-30']}),false);
  assert.equal(validateRecurrence({...annual,weekdays:[1]}),false);
});

test('weekday intervals differ from monthly workday ordinals', () => {
  const rule=ruleFor('every 3 workday');
  assert.equal(rule.businessInterval,true);
  assert.equal(firstOccurrence(rule,reference.now).day,'2026-12-09');
  assert.equal(next(rule,instant('2026-12-09')).day,'2026-12-14');
  assert.equal(next(rule,instant('2026-12-09'),instant('2026-12-15')).day,'2026-12-17');
  const weekend=ruleFor('каждые 2 рабочих дня',{...reference,now:'2026-12-12T10:00:00Z'});
  assert.equal(firstOccurrence(weekend,'2026-12-12T10:00:00Z').day,'2026-12-14');
  assert.equal(next(weekend,instant('2026-12-14')).day,'2026-12-16');
});

test('compound monthly and annual selectors produce unique chronological occurrences', () => {
  const business=ruleFor('every 15th workday, first workday, last workday');
  assert.deepEqual(business.businessOrdinals,[-1,1,15]);
  assert.equal(firstOccurrence(business,reference.now).day,'2026-12-21');
  assert.equal(next(business,instant('2026-12-21')).day,'2026-12-31');
  assert.equal(next(business,instant('2026-12-31')).day,'2027-01-01');
  const monthly=ruleFor('every 2nd and 4th Friday');
  assert.equal(firstOccurrence(monthly,reference.now).day,'2026-12-11');
  assert.equal(next(monthly,instant('2026-12-11')).day,'2026-12-25');
  const annual=ruleFor('every 1st wed jan, 3rd thu jul');
  assert.equal(firstOccurrence(annual,reference.now).day,'2027-01-06');
  assert.equal(next(annual,instant('2027-01-06')).day,'2027-07-15');
  assert.equal(next(annual,instant('2027-07-15')).day,'2028-01-05');
});

test('bounded duration is inclusive and expires at the calculated civil boundary', () => {
  const rule=ruleFor('everyday for 3 weeks');
  assert.equal(rule.until,'2026-12-29');
  assert.deepEqual(next(rule,instant('2026-12-29')),{status:'exhausted'});
  const ru=ruleFor('каждый день с 15 декабря в течение 2 недель');
  assert.equal(ru.until,'2026-12-28');
  assert.equal(firstOccurrence(ru,reference.now).day,'2026-12-15');
  assert.notEqual(parseRecurrencePhrase('every day until 15 December for 2 weeks',reference).status,'valid');
});

test('annual fifth weekdays can legitimately be more than eight years away', () => {
  const rule=ruleFor('every 5th Monday Feb',{...reference,now:'2016-03-01T10:00:00Z'});
  assert.equal(firstOccurrence(rule,'2016-03-01T10:00:00Z').day,'2044-02-29');
  assert.equal(next(rule,instant('2044-02-29')).day,'2072-02-29');
});

test('elapsed anchor aliases and explicitly recurring holidays', () => {
  const a=ruleFor('every 12 hours starting 9pm');
  const b=ruleFor('каждые 12 часов с 21:00');
  assert.deepEqual(a,b);
  assert.equal(firstOccurrence(a,reference.now).at,'2026-12-09T19:00:00.000Z');
  assert.equal(firstOccurrence(ruleFor('every Halloween'),reference.now).day,'2027-10-31');
  assert.equal(firstOccurrence(ruleFor('каждый новый год'),reference.now).day,'2027-01-01');
  assert.notEqual(parseRecurrencePhrase('every day starting 9pm',reference).status,'valid');
});
