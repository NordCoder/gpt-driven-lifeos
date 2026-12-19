import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarEntries, calendarDaySchedule } from './ui/pages/calendar/calendar-model.mjs';
import { mobileTaskPatch } from './ui/features/task-editor/model/mobile-task-patch.mjs';
import { fixture } from './test-fixture.mjs';

const day = '2026-11-30';
const next = '2026-12-01';
const at = (time) => new Date(day + 'T' + time + ':00').toISOString();
const task = (id, time, minutes) => ({
  id,
  kind: 'Task',
  title: id,
  data: {
    scheduled_at: at(time),
    scheduled_has_time: true,
    estimate_minutes: minutes,
  },
});
function schedule(rows, date = day) {
  const page = calendarEntries({ Task: rows }, { scheduled: true }, [date]);
  return calendarDaySchedule(page.get(date) || []);
}

test('hour grid packs overlapping tasks, reuses a free lane and resets on the next group', () => {
  const rows = [
    task('a', '09:15', 90),
    task('b', '09:30', 30),
    task('c', '10:00', 30),
    task('d', '10:45', 60),
  ];
  const blocks = schedule(rows.reverse()).hours.flat();
  assert.deepEqual(
    blocks.map((b) => [b.record.id, b.startMinute, b.endMinute, b.column, b.columns]),
    [
      ['a', 555, 645, 0, 2],
      ['b', 570, 600, 1, 2],
      ['c', 600, 630, 1, 2],
      ['d', 645, 705, 0, 1],
    ],
  );
});
test('duration across midnight clips the same task to each visible day, with exclusive end', () => {
  const late = task('late', '23:45', 45);
  const first = schedule([late]).hours[23][0],
    second = schedule([late], next).hours[0][0];
  assert.equal(first.endMinute, 1440);
  assert.equal(first.continuesIntoNext, true);
  assert.equal(second.record, late);
  assert.equal(second.continuesFromPrevious, true);
  assert.equal(second.endMinute, 30);
  assert.equal(schedule([task('end', '23:15', 45)], next).hours.flat().length, 0);
  late.data.scheduled_has_time = false;
  assert.equal(schedule([late]).allDay[0].record, late);
  assert.equal(schedule([late], next).allDay.length, 0);
});
test('editing or clearing duration leaves dates, deadline, description and other fields alone', async () => {
  const f = fixture();
  const note = { ...task('example', '12:00', 45).data, due_date: next, description: 'Keep' };
  const record = await f.create('Task', 'Timed', note);
  for (const minutes of [10080, 60, null]) {
    const patch = mobileTaskPatch(record, 'duration', {
      data: { ...note, estimate_minutes: minutes, description: 'Ignore' },
    });
    assert.deepEqual(patch, { data: { estimate_minutes: minutes } });
    const updated = await f.update(record, patch);
    assert.deepEqual(updated.data, { ...record.data, estimate_minutes: minutes });
    Object.assign(record, updated);
  }
  f.sqlite.close();
});
