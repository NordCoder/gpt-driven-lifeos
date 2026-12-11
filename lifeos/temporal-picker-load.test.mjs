import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeClock } from './ui/entities/task/intent/calendar.mjs';
import { calendarTaskCounts } from './ui/features/task-editor/temporal-picker/calendar-load.mjs';

const clock = makeClock({ now: '2026-12-11T12:00:00Z', zone: 'Europe/Helsinki' });
const row = (id, data, extra = {}) => ({ id, data, ...extra });
const planned = { scheduled_at: '2027-01-02T23:30:00Z', due_date: '2027-01-05' };

test('picker counts other open loaded tasks once, on their local scheduled day', () => {
  const records = [
    row('a', planned),
    row('a', planned),
    row('b', { ...planned, status: 'doing' }),
    row('self', planned),
    row('done', { ...planned, status: 'done' }),
    row('completed', { ...planned, status: 'COMPLETED' }),
    row('cancelled', { ...planned, status: 'cancelled' }),
    row('archived', planned, { archived_at: '2026-12-01' }),
    row('invalid', { scheduled_at: 'invalid' }),
    row('empty', {}),
  ];
  const before = JSON.stringify(records);
  assert.deepEqual([...calendarTaskCounts(records, 'schedule', clock, 'self')], [
    ['2027-01-03', 2],
  ]);
  assert.equal(JSON.stringify(records), before);
});

test('deadline counts preserve civil dates, separate from scheduled dates', () => {
  const records = [
    row('a', planned),
    row('b', { due_date: '2027-01-05' }),
    row('c', { scheduled_at: planned.scheduled_at }),
    row('d', { due_date: '2027-02-30' }),
  ];
  assert.deepEqual([...calendarTaskCounts(records, 'deadline', clock)], [['2027-01-05', 2]]);
  assert.deepEqual([...calendarTaskCounts(records, 'schedule', clock)], [['2027-01-03', 2]]);
  assert.equal(calendarTaskCounts([], 'deadline', clock).size, 0);
});

test('scheduled load follows explicit zones rather than the host timezone', () => {
  const records = [row('a', planned)];
  const west = makeClock({ now: '2026-12-11T12:00:00Z', zone: 'America/Los_Angeles' });
  assert.equal(calendarTaskCounts(records, 'schedule', west).get('2027-01-02'), 1);
  assert.equal(calendarTaskCounts(records, 'schedule', clock).get('2027-01-03'), 1);
});
