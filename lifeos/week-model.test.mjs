import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectWeekTasks,groupWeekTasks,filterUnscheduled} from './ui/pages/week/week-model.mjs';
import {scheduleAtDay} from './ui/shared/lib/planning-dates.mjs';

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
