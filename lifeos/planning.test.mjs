import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate } from './ui/config.mjs';
import { historyDays, monthDays, monthAtOffset, weekRangeLabel, scheduleAtDay } from './ui/shared/lib/planning-dates.mjs';
import { calendarEntries, calendarWeek, navigateCalendar, calendarDaySchedule, calendarCreateDefaults } from './ui/pages/calendar/calendar-model.mjs';
import { overviewTasks } from './ui/overview.mjs';
import { getDraftKey } from './ui/features/task-editor/model/draft-store.mjs';

test('history follows actual completion time, local midnight and unknown legacy dates', () => {
  const before = new Date(2026, 11, 2, 23, 55).toISOString();
  const after = new Date(2026, 11, 3, 0, 5).toISOString();
  const rows = Object.freeze([null, before, 'invalid', after, after]);
  assert.deepEqual(historyDays(rows, value => value), [
    ['2026-12-03', [after, after]],
    ['2026-12-02', [before]],
    ['', [null, 'invalid']],
  ]);
  const offsets = ['2026-12-03T11:00:00+03:00', '2026-12-03T09:00:00Z'];
  assert.deepEqual(historyDays(offsets, value => value).flatMap(([, items]) => items), [...offsets].reverse());
});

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

test('compact calendar ranges omit only the current year, never a year boundary', () => {
  const start = new Date(2026, 10, 30);
  const end = new Date(2026, 11, 6);
  assert.equal(weekRangeLabel(start, end, 2026), '30 Nov – 6 Dec');
  assert.equal(weekRangeLabel(start, end, 2027), '30 Nov – 6 Dec 2026');
  assert.equal(
    weekRangeLabel(new Date(2026, 11, 28), new Date(2027, 0, 3), 2027),
    '28 Dec 2026 – 3 Jan 2027',
  );
});

test('calendar layers are independent and distinguish deadlines from planned dates', () => {
  const records = {
    Task: [
      {id:'task',title:'Task',data:{due_date:'2026-12-09',scheduled_at:new Date(2026,11,7,9).toISOString(),scheduled_has_time:true}},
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

test('today includes overdue deadlines and past schedule and deduplicates tasks', () => {
  const tasks = [
    {id:'both',data:{due_date:'2026-12-06',scheduled_at:new Date(2026,11,7,9).toISOString()}},
    {id:'past-schedule',data:{scheduled_at:new Date(2026,11,6,9).toISOString()}},
    {id:'today',data:{due_date:'2026-12-07',scheduled_at:new Date(2026,11,7,12).toISOString()}},
  ];
  const result = overviewTasks(tasks,'2026-12-07',localDate);
  assert.deepEqual(result.overdue.map((task)=>task.id),['both','past-schedule']);
  assert.deepEqual(result.due.map((task)=>task.id),['today']);
});

test('schedule preserves local time and day-specific draft identity', () => {
  const before = new Date(2026,11,7,9,15,12).toISOString();
  const after = scheduleAtDay('2026-12-08',before);
  assert.equal(after,new Date(2026,11,8,9,15,12).toISOString());
  assert.equal(scheduleAtDay('',before),'');
  assert.notEqual(getDraftKey(null,{data:{scheduled_at:before}}),getDraftKey(null,{data:{scheduled_at:after}}));
});


test('calendar period navigation preserves local dates across month and year boundaries',()=>{
 const week=calendarWeek('2027-01-01');
 assert.deepEqual(week,['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
 assert.equal(navigateCalendar('2026-12-31','day',1),'2027-01-01');
 assert.equal(navigateCalendar('2026-12-31','week',1),'2027-01-07');
 assert.equal(navigateCalendar('2026-12-31','month',1),'2027-01-01');
});
test('all-day tasks and deadlines never appear at the noon storage anchor',()=>{
 const day='2026-12-08';
 const allDay=calendarCreateDefaults('scheduled',day);
 const timed=calendarCreateDefaults('scheduled',day,'09:15');
 const deadline=calendarCreateDefaults('deadlines',day);
 assert.deepEqual(deadline,{kind:'Task',defaults:{data:{due_date:day}}});
 assert.equal(allDay.defaults.data.scheduled_has_time,false);
 assert.equal(timed.defaults.data.scheduled_has_time,true);
 const rows=[allDay,timed,deadline].map(({defaults},i)=>({id:String(i),title:String(i),kind:'Task',data:defaults.data}));
 const records={Task:[...rows,{id:'legacy',title:'Legacy',kind:'Task',data:{scheduled_at:allDay.defaults.data.scheduled_at}}]};
 const schedule=calendarDaySchedule(calendarEntries(records,{deadlines:true,scheduled:true}).get(day));
 assert.deepEqual(schedule.allDay.map(e=>e.record.id),['0','2','legacy']);
 assert.deepEqual(schedule.hours[9].map(e=>e.record.id),['1']);
 assert.equal(schedule.hours[12].length,0);
 assert.equal(schedule.hours.length,24);
 assert.equal(calendarCreateDefaults('scheduled',day,'24:00'),null);
});
