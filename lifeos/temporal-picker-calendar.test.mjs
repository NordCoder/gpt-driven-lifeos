import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calendarShortcuts,
  isCalendarDay,
  monthGrid,
  monthKey,
  scheduleOnDay,
  shiftMonth,
} from './ui/features/task-editor/temporal-picker/calendar-model.mjs';

const reference = (now = '2026-12-11T12:00:00Z', zone = 'Europe/Tallinn', weekStart = 1) => ({
  now, zone, weekStart, dateOrder: 'DMY', weekendStart: 6,
});

test('civil dates reject invalid days and normalize only to a month start', () => {
  for (const value of ['', null, '0000-01-01', '2026-02-29', '2027-13-01', '2026-1-01', '2026-04-31']) {
    assert.equal(isCalendarDay(value), false);
    assert.equal(monthKey(value), null);
    assert.equal(monthGrid(value), null);
  }
  assert.equal(isCalendarDay('2028-02-29'), true);
  assert.equal(monthKey('2028-02-29'), '2028-02-01');
});

test('continuous calendar uses exactly seven cells per week without neighboring month duplicates', () => {
  for (let year = 2024; year <= 2030; year++) {
    for (let month = 1; month <= 12; month++) {
      const key = `${year}-${String(month).padStart(2, '0')}-01`;
      for (let start = 1; start <= 7; start++) {
        const grid = monthGrid(key, start);
        assert.equal(grid.month, key);
        assert.ok(grid.weeks.length >= 4 && grid.weeks.length <= 6);
        assert.ok(grid.weeks.every(week => week.length === 7));
        const dates = grid.weeks.flat().filter(Boolean);
        const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
        assert.deepEqual(dates, Array.from({length: days}, (_, i) => key.slice(0, 8) + String(i + 1).padStart(2, '0')));
        assert.equal(grid.weeks.flat().indexOf(key), ((new Date(key + 'T00:00:00Z').getUTCDay() || 7) - start + 7) % 7);
      }
    }
  }
  assert.equal(monthGrid('2027-02-01').weeks.length, 4);
  assert.equal(monthGrid('2027-05-01').weeks.length, 6);
  assert.equal(monthGrid('2027-02-01', 0), null);
});

test('month navigation handles year and supported calendar boundaries', () => {
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftMonth('2027-01-31', -1), '2026-12-01');
  assert.equal(shiftMonth('2028-02-29', 12), '2029-02-01');
  assert.equal(shiftMonth('0001-01-01', -1), null);
  assert.equal(shiftMonth('9999-12-01', 1), null);
  assert.equal(shiftMonth('2026-12-01', 0.5), null);
});

test('quick dates follow the reference timezone and configured start of week', () => {
  assert.deepEqual(calendarShortcuts(reference()), {today:'2026-12-11',tomorrow:'2026-12-12',nextWeek:'2026-12-14',noDate:''});
  const midnight = '2026-12-13T23:30:00Z';
  assert.deepEqual(calendarShortcuts(reference(midnight)), {today:'2026-12-14',tomorrow:'2026-12-15',nextWeek:'2026-12-21',noDate:''});
  assert.equal(calendarShortcuts(reference(midnight, 'America/Los_Angeles')).today, '2026-12-13');
  assert.equal(calendarShortcuts(reference(midnight, 'America/Los_Angeles', 7)).nextWeek, '2026-12-20');
  assert.equal(calendarShortcuts(reference('2026-12-31T12:00:00Z')).tomorrow, '2027-01-01');
});

test('date-only scheduling and explicit time use local civil time, not host timezone', () => {
  const ref = reference();
  assert.deepEqual(scheduleOnDay('2026-12-15', null, ref), {at:'2026-12-15T10:00:00.000Z',hasTime:false});
  const timed = scheduleOnDay('2026-12-15', null, ref, '16:30');
  assert.deepEqual(timed, {at:'2026-12-15T14:30:00.000Z',hasTime:true});
  assert.deepEqual(scheduleOnDay('2026-12-15', timed, ref, ''), {at:'2026-12-15T10:00:00.000Z',hasTime:false});
  assert.deepEqual(scheduleOnDay('', timed, ref), {at:'',hasTime:false});
  for (const time of ['24:00', '13:60', '9:30']) assert.equal(scheduleOnDay('2026-12-15', null, ref, time), null);
  assert.equal(scheduleOnDay('2026-02-30', timed, ref), null);
});

test('day changes retain existing wall time and exact untouched instants', () => {
  const ref = reference();
  const prior = {at:'2027-03-27T14:30:12.345Z',hasTime:true};
  assert.deepEqual(scheduleOnDay('2027-03-27', prior, ref), prior);
  assert.deepEqual(scheduleOnDay('2027-03-29', prior, ref), {at:'2027-03-29T13:30:12.345Z',hasTime:true});
  const dateOnly = {at:'2027-03-27T11:42:00.000Z',hasTime:false};
  assert.deepEqual(scheduleOnDay('2027-03-27', dateOnly, ref), dateOnly);
  assert.deepEqual(scheduleOnDay('2027-03-29', dateOnly, ref), {at:'2027-03-29T09:00:00.000Z',hasTime:false});
});

test('missing DST hours and skipped civil days are rejected; folds use the existing earliest policy', () => {
  const ref = reference();
  assert.equal(scheduleOnDay('2027-03-28', null, ref, '03:30'), null);
  assert.equal(scheduleOnDay('2027-03-28', {at:'2027-03-27T01:30:00.000Z',hasTime:true}, ref), null);
  assert.equal(scheduleOnDay('2011-12-30', null, reference('2011-12-29T10:00:00Z','Pacific/Apia')), null);
  assert.deepEqual(scheduleOnDay('2027-10-31', null, ref, '03:30'), {at:'2027-10-31T00:30:00.000Z',hasTime:true});
  const later = {at:'2027-10-31T01:30:00.000Z',hasTime:true};
  assert.deepEqual(scheduleOnDay('2027-10-31', later, ref), later);
});
