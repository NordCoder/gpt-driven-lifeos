import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectWeekTasks,groupWeekTasks,filterUnscheduled} from './ui/pages/week/week-model.mjs';
import {scheduleAtDay} from './ui/shared/lib/planning-dates.mjs';
import {orderDayTasks} from './ui/entities/task/tree.mjs';
import {weekDates} from './ui/pages/week/week-dates.mjs';
import {releaseWeekDrag,sampleWeekDrag,weekSwipeAxis,weekSwipeDirection,weekSwipeProgress,scrollWeekDay} from './ui/pages/week/week-gestures.mjs';
import {calendarBounds} from './ui/config.mjs';

const day='2026-12-07',next='2026-12-08';
const record={id:'a',revision:2,project_id:'project',data:{due_date:day,scheduled_at:scheduleAtDay(day)}};
test('schedule projection is immediate, reversible and leaves deadline and owner untouched',()=>{
 const moves=new Map([['a',{revision:2,scheduledAt:scheduleAtDay(next),status:'saving'}]]);
 const projected=projectWeekTasks([record],moves);
 assert.equal(groupWeekTasks(projected,[day,next]).grouped.get(next)[0].id,'a');
 assert.equal(projected[0].data.due_date,day);
 assert.equal(projected[0].project_id,'project');
 assert.equal(groupWeekTasks(projectWeekTasks([record],new Map()),[day,next]).grouped.get(day)[0].id,'a');
 assert.equal(projectWeekTasks([{...record,revision:3}],moves)[0].data.scheduled_at,record.data.scheduled_at);
});
test('deadline alone is not a schedule; project filters preserve ownership',()=>{
 const due={id:'b',data:{due_date:day}},later={...record,id:'c',data:{scheduled_at:scheduleAtDay('2027-01-01')}};
 const result=groupWeekTasks([record,due,later],[day,next]);
 assert.deepEqual(result.unscheduled,[due]);
 assert.deepEqual(result.otherDates,[later]);
 assert.deepEqual(filterUnscheduled([record,due],'inbox'),[due]);
 assert.deepEqual(filterUnscheduled([record,due],'project'),[record]);
 const clear=projectWeekTasks([record],new Map([['a',{revision:2,scheduledAt:null}]]));
 assert.equal(groupWeekTasks(clear,[day,next]).unscheduled[0].data.due_date,day);
});

test('week navigation uses seven local civil days across year and DST boundaries',()=>{
 const bounds=calendarBounds(new Date(2026,11,30,12));
 const keys=offset=>weekDates(offset,bounds).map(date=>date.key);
 assert.deepEqual(keys(0),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
 assert.equal(keys(1)[0],'2027-01-04');
 assert.equal(keys(-1).at(-1),'2026-12-27');
 const spring=calendarBounds(new Date(2027,2,27,12));
 assert.deepEqual(weekDates(0,spring).map(date=>date.key),['2027-03-22','2027-03-23','2027-03-24','2027-03-25','2027-03-26','2027-03-27','2027-03-28']);
 assert.equal(weekDates(1,spring)[0].key,'2027-03-29');
 assert.ok(weekDates(0,spring).every(date=>date.today===spring.today&&date.date.getHours()===12));
});

test('week swipes ignore short, vertical and diagonal movement',()=>{
 assert.equal(weekSwipeDirection(-90,5),1);
 assert.equal(weekSwipeDirection(90,-5),-1);
 for(const [x,y] of [[0,0],[55,0],[80,100],[-60,40],[56,38]])assert.equal(weekSwipeDirection(x,y),0);
});
test('jump offsets sticky header and date strip and restores inline styles',()=>{
 const properties=new Map([['scroll-margin-top','12px']]);
 const style={getPropertyValue:k=>properties.get(k)||'',getPropertyPriority:()=>'',setProperty:(k,v)=>properties.set(k,v),removeProperty:k=>properties.delete(k)};
 let called=0;
 const section={style,scrollIntoView:options=>{called++;assert.equal(properties.get('scroll-margin-top'),'148px');assert.equal(options.block,'start')}};
 let stripBottom=140,headerBottom=84;
 const doc={
  getElementById:id=>id==='week-day-2026-12-11'?section:null,
  querySelector:selector=>({getBoundingClientRect:()=>selector.includes('header')
   ?{bottom:headerBottom,height:84}:{bottom:stripBottom,height:56}}),
 };
 scrollWeekDay('2026-12-11',doc);
 assert.equal(called,1);
 assert.equal(properties.get('scroll-margin-top'),'12px');
 scrollWeekDay('missing',doc);
 assert.equal(called,1);
 // The expanded title below the toolbar will scroll away during the jump.
 stripBottom=212;
 scrollWeekDay('2026-12-11',doc);
 assert.equal(called,2);
 assert.equal(properties.get('scroll-margin-top'),'12px');
 headerBottom=-16;
 scrollWeekDay('2026-12-11',doc);
 assert.equal(called,3);
 assert.equal(properties.get('scroll-margin-top'),'12px');
});

test('week drag locks only horizontal movement and follows the pointer within one page',()=>{
 assert.equal(weekSwipeAxis(3,3),null);
 assert.equal(weekSwipeAxis(-20,5),'horizontal');
 assert.equal(weekSwipeAxis(20,40),'vertical');
 assert.equal(weekSwipeAxis(20,15),null);
 assert.equal(weekSwipeProgress(-90,360),-25);
 assert.equal(weekSwipeProgress(90,360),25);
 assert.equal(weekSwipeProgress(900,360),100);
 assert.equal(weekSwipeProgress(-900,360),-100);
});

test('week release combines width, recent flicks, braking and pauses',()=>{
  const samples=[];
  assert.equal(sampleWeekDrag(samples,100,0),0);
  const velocity=sampleWeekDrag(samples,64,40);
  assert.equal(releaseWeekDrag(-36,390,velocity),1);
  assert.equal(releaseWeekDrag(-22,390,velocity),0);
  assert.equal(releaseWeekDrag(-36,390,sampleWeekDrag(samples,64,300)),0);
  assert.equal(releaseWeekDrag(62,320,0),-1);
  assert.equal(releaseWeekDrag(62,740,0),0);
  assert.equal(releaseWeekDrag(-150,740,0),1);
  assert.equal(releaseWeekDrag(-80,390,0.65),0);
  assert.equal(releaseWeekDrag(80,390,0.65),-1);
});

test('week waits through initial vertical jitter and acquires deliberate diagonal swipes',()=>{
 assert.equal(weekSwipeAxis(3,12),null);
 assert.equal(weekSwipeAxis(17,17),null);
 assert.equal(weekSwipeAxis(-42,30),'horizontal');
 assert.equal(weekSwipeAxis(9,24),'vertical');
});

test('day agendas put timed work in order, keep manual ties, and ignore all-day placeholder clocks', () => {
  const local = (id, clock, position, timed = true, date = day) => ({
    id,
    data: {
      scheduled_at: new Date(date + 'T' + clock + ':00').toISOString(),
      scheduled_has_time: timed,
      position,
    },
  });
  const a = local('morning', '09:00', 8);
  const b = local('first', '09:00', 2);
  const allDay = local('all-day', '00:00', 1, false);
  const lunch = local('lunch', '13:00', 1);
  const midnight = local('midnight', '00:00', 9);
  const tasks = Object.freeze([allDay, lunch, a, midnight, b]);
  const agenda = groupWeekTasks(tasks, [day, next]).grouped.get(day);
  assert.deepEqual(agenda, [midnight, b, a, lunch, allDay]);
  const deadline = local('tomorrow', '08:00', 4, true, next);
  deadline.data.due_date = day;
  assert.deepEqual(orderDayTasks([deadline, ...tasks], day), [midnight, b, a, lunch, deadline, allDay]);
  assert.deepEqual(tasks, [allDay, lunch, a, midnight, b]);
});
