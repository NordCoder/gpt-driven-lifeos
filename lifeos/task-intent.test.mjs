import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDateIntent, parseRepeatIntent, isSupportedRepeat, nextRepeatDate} from './ui/task-intent.mjs';

const today = new Date(2026, 11, 7, 12);

test('a full ISO date is recognised as one date, not as its DD-MM tail', () => {
  assert.deepEqual(parseDateIntent('Оплатить 2026-12-07', today), {phrase: '2026-12-07', date: '2026-12-07'});
});

test('a plain DD-MM date keeps its existing meaning', () => {
  assert.deepEqual(parseDateIntent('Оплатить 12.07', today), {phrase: '12.07', date: '2026-07-12'});
  assert.deepEqual(parseDateIntent('Оплатить 12-07', today), {phrase: '12-07', date: '2026-07-12'});
  assert.deepEqual(parseDateIntent('Оплатить 12-07-2027', today), {phrase: '12-07-2027', date: '2027-07-12'});
});

test('an impossible ISO-looking date is not silently reinterpreted', () => {
  assert.equal(parseDateIntent('Оплатить 2026-13-07', today), null);
});

test('relative dates and repeat intents are unaffected', () => {
  assert.deepEqual(parseDateIntent('Позвонить завтра', today), {phrase: 'завтра', date: '2026-12-08'});
  assert.equal(parseRepeatIntent('Платить каждый день'), 'каждый день');
});

test('new recurrence rules are explicit, not substring matches', () => {
  for (const value of ['', 'daily', ' Weekly ', 'every day', 'every week', 'ежедневно', 'каждую пятницу', 'каждый понедельник'])
    assert.equal(isSupportedRepeat(value), true, value);
  for (const value of ['monthly', 'every 3 days', 'не каждый понедельник', 'каждую пятницу и субботу', 'понедельник'])
    assert.equal(isSupportedRepeat(value), false, value);
});

// Historical records can still hold localized repeat strings. Completion must
// recognize the same single-weekday vocabulary as the current editor.
test('legacy weekday abbreviations and full forms share the current frequency grammar', () => {
  const cases = [
    ['каждый пн', '2026-12-14'],
    ['каждый вт', '2026-12-08'],
    ['каждую ср', '2026-12-09'],
    ['каждый чт', '2026-12-10'],
    ['каждую пт', '2026-12-11'],
    ['каждую сб', '2026-12-12'],
    ['каждое вс', '2026-12-13'],
    ['каждое воскресенье', '2026-12-13'],
    ['Every Sunday', '2026-12-13'],
    ['  КАЖДОЕ   ВС  ', '2026-12-13'],
  ];
  for (const [repeat, expected] of cases) {
    assert.equal(isSupportedRepeat(repeat), true, repeat);
    assert.equal(nextRepeatDate({data: {repeat, due_date: '2026-12-07'}}, today), expected, repeat);
  }
});

test('legacy weekday completion skips overdue occurrences and never repeats the same day', () => {
  const sunday = new Date(2026, 11, 13, 12);
  for (const due_date of ['2026-11-29', '2026-12-13']) {
    assert.equal(nextRepeatDate({data: {repeat: 'каждое вс', due_date}}, sunday), '2026-12-20');
  }
  const scheduled_at = new Date(2026, 11, 20, 9, 15).toISOString();
  assert.equal(nextRepeatDate({data: {repeat: 'каждое вс', scheduled_at}}, sunday), '2026-12-27');
});

test('legacy completion rejects advanced or malformed clauses instead of silently choosing a weekday', () => {
  for (const repeat of ['every! day', 'every 3 days', 'every mon and fri', 'каждую пятницу в 19:00', 'не каждый понедельник', 'каждый понедельник мусор']) {
    assert.equal(isSupportedRepeat(repeat), false, repeat);
    assert.equal(nextRepeatDate({data: {repeat, due_date: '2026-12-07'}}, today), undefined, repeat);
  }
  assert.equal(nextRepeatDate({data: {}}, today), null);
  assert.equal(nextRepeatDate({data: {repeat: 'daily'}}, today), '2026-12-08');
  assert.equal(nextRepeatDate({data: {repeat: 'weekly'}}, today), '2026-12-14');
});

test('stored bare weekdays retain compatibility without accepting bare weekdays as new legacy rules', () => {
  for (const repeat of ['воскресенье', 'вс', 'Sunday']) {
    assert.equal(isSupportedRepeat(repeat), false, repeat);
    assert.equal(nextRepeatDate({data: {repeat, due_date: '2026-12-07'}}, today), '2026-12-13', repeat);
  }
});
