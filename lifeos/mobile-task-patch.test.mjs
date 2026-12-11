import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mobileTaskPatch,mobileSubtaskDefaults} from './ui/features/task-editor/model/mobile-task-patch.mjs';

const record={id:'parent',title:'Original',project_id:'p',area_id:'a',data:{description:'Keep',priority:'high',due_date:'2027-01-03',scheduled_at:'2027-01-02T09:00:00Z',scheduled_has_time:true,section_id:'s',subject_id:'subject',parent_id:'root',position:12,labels:'one,two',status:'doing',repeat:'weekly',notes:'Untouched'}};
const values={title:'Changed',project_id:'other',area_id:'a',data:{...record.data,description:'New',priority:'urgent',due_date:'2027-01-04',scheduled_at:null,scheduled_has_time:false,section_id:null,section:null,subject_id:null,parent_id:null,position:null,labels:'two',status:'todo',repeat:null}};
test('mobile property writes cannot rewrite unrelated fields',()=>{
 assert.deepEqual(mobileTaskPatch(record,'title',values),{title:'Changed'});
 assert.deepEqual(mobileTaskPatch(record,'description',values),{data:{description:'New'}});
 assert.deepEqual(mobileTaskPatch(record,'priority',values),{data:{priority:'urgent'}});
 assert.deepEqual(mobileTaskPatch(record,'date',values),{data:{due_date:'2027-01-04'}});
 assert.deepEqual(mobileTaskPatch(record,'schedule',values),{data:{scheduled_at:null,scheduled_has_time:false}});
 assert.deepEqual(mobileTaskPatch(record,'labels',values),{data:{labels:'two'}});
 assert.deepEqual(mobileTaskPatch(record,'status',values),{data:{status:'todo'}});
 assert.deepEqual(mobileTaskPatch(record,'repeat',values),{data:{repeat:null}});
 assert.deepEqual(mobileTaskPatch(record,'parent',values),{data:{parent_id:null,position:null}});
 assert.deepEqual(mobileTaskPatch(record,'project',values),{project_id:'other',data:{subject_id:null,section_id:null}});
 assert.deepEqual(mobileTaskPatch(record,'section',values),{data:{section_id:null}});
});
test('unchanged field and unknown field do not write',()=>{
 assert.deepEqual(mobileTaskPatch(record,'project',record),{});
 assert.deepEqual(mobileTaskPatch(record,'title',record),{});
 assert.deepEqual(mobileTaskPatch(record,'missing',values),{});
});
test('new mobile subtask inherits parent scope, not the parent dates, labels or priority',()=>{
 assert.deepEqual(mobileSubtaskDefaults(record,[{id:'s'}]),{project_id:'p',area_id:'a',preserveScope:true,data:{parent_id:'parent',subject_id:'subject',section_id:'s'}});
 assert.deepEqual(mobileSubtaskDefaults(record,[{id:'s',archived_at:'yesterday'}]).data,{parent_id:'parent',subject_id:'subject'});
});
test('accepting an unchanged default in a property sheet does not increment a revision',()=>{
 const empty={id:'task',title:'Task',data:{}};
 const defaults={title:'Task',data:{priority:'normal',status:'todo',scheduled_has_time:false}};
 for(const field of ['priority','status','schedule']) assert.deepEqual(mobileTaskPatch(empty,field,defaults),{});
});

test('structured recurrence edits persist rule and initial occurrence together, not unrelated data',()=>{
 const rule={version:1,unit:'day',interval:3,basis:'scheduled',anchor:'2027-01-02',zone:'UTC',time:null};
 const next={...values,data:{...values.data,recurrence:rule,scheduled_at:'2027-01-02T12:00:00Z',scheduled_has_time:false}};
 assert.deepEqual(mobileTaskPatch(record,'repeat',next),{data:{repeat:null,recurrence:rule,scheduled_at:'2027-01-02T12:00:00Z',scheduled_has_time:false}});
 const structured={...record,data:{...record.data,repeat:null,recurrence:rule}};
 assert.deepEqual(mobileTaskPatch(structured,'repeat',{...next,data:{...structured.data,recurrence:null}}),{data:{recurrence:null}});
 assert.deepEqual(mobileTaskPatch(structured,'title',next),{title:'Changed'});
});

test('scheduled picker includes recurrence only when explicitly edited, atomically with the date',()=>{
 const rule={version:1,unit:'week',interval:2,basis:'scheduled',anchor:'2027-01-02',zone:'UTC',time:null};
 const next={...values,temporalRepeat:true,data:{...values.data,recurrence:rule,scheduled_at:'2027-01-02T12:00:00Z',scheduled_has_time:false}};
 assert.deepEqual(mobileTaskPatch(record,'schedule',next),{data:{scheduled_at:'2027-01-02T12:00:00Z',scheduled_has_time:false,repeat:null,recurrence:rule}});
 assert.deepEqual(mobileTaskPatch(record,'schedule',{...next,temporalRepeat:false}),{data:{scheduled_at:'2027-01-02T12:00:00Z',scheduled_has_time:false}});
 assert.deepEqual(mobileTaskPatch(record,'date',next),{data:{due_date:'2027-01-04'}});
});
