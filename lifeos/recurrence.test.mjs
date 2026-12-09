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
