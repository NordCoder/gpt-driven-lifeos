import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { calendarEntries, calendarDaySchedule, calendarWeek, navigateCalendar, calendarCreateDefaults } from './ui/pages/calendar/calendar-model.mjs';
import { checkedScheduleAtDay, datetimeInputValue, eventDaySegment, parseDatetimeInput, isInvalidDatetimeDraft } from './ui/shared/lib/planning-dates.mjs';
import { overviewTasks } from './ui/overview.mjs';
import { localDate } from './ui/config.mjs';

const day = '2026-12-08';
const at = (date, time) => new Date(date + 'T' + time).toISOString();
const event = {id:'event',kind:'Event',title:'Conference',data:{start:at('2026-12-07','22:00:00'),end:at('2026-12-10','00:00:00')}};

test('a multi-day event appears on each intersecting local date; midnight end is exclusive', () => {
  const days = ['2026-12-06','2026-12-07','2026-12-08','2026-12-09','2026-12-10'];
  const entries = calendarEntries({Event:[event]}, {events:true}, days);
  assert.deepEqual([...entries.keys()], days.slice(1,4));
  const first = entries.get(days[1])[0];
  const middle = entries.get(days[2])[0];
  const last = entries.get(days[3])[0];
  assert.equal(first.time,event.data.start);
  assert.equal(first.continuesIntoNext,true);
  assert.equal(middle.continuesFromPrevious,true);
  assert.equal(middle.time,null);
  assert.equal(middle.continuesIntoNext,true);
  assert.equal(last.end,event.data.end);
  assert.equal(last.continuesIntoNext,false);
  assert.equal(calendarDaySchedule(entries.get(day)).allDay[0].record.id,event.id);
  assert.equal(eventDaySegment(event,days[4]),null);
  assert.equal(eventDaySegment({...event,archived_at:event.data.start},day),null);
  assert.equal(eventDaySegment({...event,data:{start:event.data.start}},day),null);
});

test('visible-range expansion is bounded even for a many-year imported event', () => {
  const long = {...event,data:{start:at('2020-01-01','00:00:00'),end:at('2040-01-01','00:00:00')}};
  const days = calendarWeek(day);
  assert.deepEqual([...calendarEntries({Event:[long]},{events:true},days).keys()],days);
  assert.equal(calendarEntries({Event:[long]},{events:false},days).size,0);
});

test('Today includes exact scheduled or due date once; missed schedule and missed deadline are overdue', () => {
  const task = (id,data) => ({id,kind:'Task',title:id,data});
  const rows = [
    task('due only',{due_date:day}),
    task('scheduled only',{scheduled_at:at(day,'12:00:00')}),
    task('both',{due_date:day,scheduled_at:at(day,'11:00:00')}),
    task('overdue',{due_date:'2026-12-07',scheduled_at:at(day,'13:00:00')}),
    task('past planned',{scheduled_at:at('2026-12-07','09:00:00')}),
    task('moved but due',{due_date:day,scheduled_at:at('2026-12-09','09:00:00')}),
    task('done',{status:'done',due_date:day}),
    task('cancelled',{status:'cancelled',due_date:day}),
  ];
  const result = overviewTasks(rows,day,localDate);
  assert.deepEqual(result.due.map(row=>row.id),['due only','scheduled only','both','moved but due']);
  assert.deepEqual(result.overdue.map(row=>row.id),['overdue','past planned']);
});

test('checked day moves retain wall clock precision and reject invalid destination dates', () => {
  const existing = at(day,'09:15:12.123');
  assert.equal(checkedScheduleAtDay('2026-12-09',existing),at('2026-12-09','09:15:12.123'));
  assert.equal(checkedScheduleAtDay('2026-02-30',existing),null);
  assert.equal(checkedScheduleAtDay('',existing),'');
  assert.equal(checkedScheduleAtDay('2026-12-09'),at('2026-12-09','12:00:00'));
  assert.equal(datetimeInputValue(parseDatetimeInput(day+'T09:15')),day+'T09:15');
  assert.equal(parseDatetimeInput(''),null);
  assert.equal(isInvalidDatetimeDraft(day+'T09:15'),true);
  assert.equal(isInvalidDatetimeDraft(at(day,'09:15:00')),false);
});

test('DST gaps are rejected rather than moved an hour; repeated hour uses the earlier instant', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { checkedScheduleAtDay, scheduleAtTime, parseDatetimeInput, datetimeInputValue, isInvalidDatetimeDraft, eventDaySegment } from './lifeos/ui/shared/lib/planning-dates.mjs';
    import { calendarWeek, calendarCreateDefaults } from './lifeos/ui/pages/calendar/calendar-model.mjs';
    const gap='2026-03-29T03:30';
    assert.equal(scheduleAtTime('2026-03-29','03:30'),null);
    assert.equal(calendarCreateDefaults('scheduled','2026-03-29','03:30'),null);
    assert.equal(checkedScheduleAtDay('2026-03-29',new Date('2026-03-28T03:30:00').toISOString()),null);
    assert.equal(parseDatetimeInput(gap),gap);
    assert.equal(datetimeInputValue(gap),gap);
    assert.equal(isInvalidDatetimeDraft(gap),true);
    assert.equal(scheduleAtTime('2026-10-25','03:30'),'2026-10-25T00:30:00.000Z');
    assert.equal(checkedScheduleAtDay('2026-03-29',new Date('2026-03-28T09:15:00').toISOString()),'2026-03-29T06:15:00.000Z');
    const event={data:{start:new Date('2026-03-28T23:00:00').toISOString(),end:new Date('2026-03-30T00:00:00').toISOString()}};
    assert.ok(eventDaySegment(event,'2026-03-29'));
    assert.equal(eventDaySegment(event,'2026-03-30'),null);
    assert.deepEqual(calendarWeek('2026-03-29'),['2026-03-23','2026-03-24','2026-03-25','2026-03-26','2026-03-27','2026-03-28','2026-03-29']);
  `;
  const result = spawnSync(process.execPath,['--input-type=module','-e',script],{
    cwd:process.cwd(),env:{...process.env,TZ:'Europe/Helsinki'},encoding:'utf8'
  });
  assert.equal(result.status,0,result.stderr);
});

test('calendar period and all-day versus deadline defaults are independent', () => {
  assert.equal(navigateCalendar('2026-12-31','day',1),'2027-01-01');
  assert.equal(navigateCalendar('2026-12-31','month',1),'2027-01-01');
  assert.deepEqual(calendarWeek('2027-01-01'),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
  const scheduled = calendarCreateDefaults('scheduled',day);
  const deadline = calendarCreateDefaults('deadlines',day);
  assert.equal(scheduled.defaults.data.scheduled_has_time,false);
  assert.equal(scheduled.defaults.data.due_date,undefined);
  assert.deepEqual(deadline.defaults.data,{due_date:day});
});
