import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate } from './ui/config.mjs';
import { monthDays, monthAtOffset, weekRangeLabel, scheduleAtDay } from './ui/shared/lib/planning-dates.mjs';
import { calendarEntries } from './ui/pages/calendar/calendar-model.mjs';
import { overviewTasks } from './ui/overview.mjs';
import { getDraftKey } from './ui/features/task-editor/model/draft-store.mjs';

test('month grid uses 42 unique local days from Monday and handles year rollover', () => {
  const month = monthAtOffset(new Date(2026, 11, 31, 12), 1);
  const days = monthDays(month);
  assert.equal(month.getFullYear(), 2027);
  assert.equal(month.getMonth(), 0);
  assert.equal(days.length, 42);
  assert.equal(days[0].date.getDay(), 1);
  assert.equal(new Set(days.map((day) => day.key)).size, 42);
  assert.equal(days.filter((day) => !day.outside).length, 31);
  assert.equal(weekRangeLabel(new Date(2026,11,28),new Date(2027,0,3)), '28 Dec 2026 – 3 Jan 2027');
  assert.equal(weekRangeLabel(new Date(2026,11,7),new Date(2026,11,13)), '7–13 Dec 2026');
});

test('calendar layers are independent and distinguish deadlines from planned dates', () => {
  const records = {
    Task: [
      {id:'task',title:'Task',data:{due_date:'2026-12-09',scheduled_at:new Date(2026,11,7,9).toISOString()}},
      {id:'done',title:'Done',data:{status:'completed',due_date:'2026-12-09'}},
      {id:'cancelled',title:'Cancelled',data:{status:'Cancelled',due_date:'2026-12-09'}},
    ],
    Event: [{id:'event',title:'Event',data:{start:new Date(2026,11,7,10).toISOString()}}],
  };
  const entries = calendarEntries(records,{events:true,deadlines:true,scheduled:true});
  assert.deepEqual(entries.get('2026-12-07').map((entry)=>entry.type), ['scheduled','events']);
  assert.deepEqual(entries.get('2026-12-09').map((entry)=>entry.record.id), ['task']);
  assert.equal(calendarEntries(records,{events:true}).size,1);
  assert.equal(calendarEntries(records,{}).size,0);
});

test('today distinguishes overdue deadlines from past schedule and deduplicates tasks', () => {
  const tasks = [
    {id:'both',data:{due_date:'2026-12-06',scheduled_at:new Date(2026,11,7,9).toISOString()}},
    {id:'past-schedule',data:{scheduled_at:new Date(2026,11,6,9).toISOString()}},
    {id:'today',data:{due_date:'2026-12-07',scheduled_at:new Date(2026,11,7,12).toISOString()}},
  ];
  const result = overviewTasks(tasks,'2026-12-07',localDate);
  assert.deepEqual(result.overdue.map((task)=>task.id),['both']);
  assert.deepEqual(result.due.map((task)=>task.id),['today']);
});

test('schedule preserves local time and day-specific draft identity', () => {
  const before = new Date(2026,11,7,9,15,12).toISOString();
  const after = scheduleAtDay('2026-12-08',before);
  assert.equal(after,new Date(2026,11,8,9,15,12).toISOString());
  assert.equal(scheduleAtDay('',before),'');
  assert.notEqual(getDraftKey(null,{data:{scheduled_at:before}}),getDraftKey(null,{data:{scheduled_at:after}}));
});
