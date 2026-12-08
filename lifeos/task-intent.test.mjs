import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDateIntent, parseRepeatIntent, isSupportedRepeat} from './ui/task-intent.mjs';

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
