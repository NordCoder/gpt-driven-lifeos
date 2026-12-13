import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repeatDates} from './ui/features/task-mutations/model/repeat-dates.mjs';
import {localDate} from './ui/config.mjs';
import {legacyOccurrence} from './domain/legacy-recurrence.mjs';

test('scheduled-only recurring task remains without a deadline',()=>{
  const result=repeatDates({scheduled_at:new Date(2027,0,10,9,15).toISOString(),scheduled_has_time:true},'2027-01-11');
  assert.equal(result.due_date,null);
  assert.equal(result.scheduled_at,new Date(2027,0,11,9,15).toISOString());
  assert.equal(result.scheduled_has_time,true);
});

test('recurring task preserves gap between planned date and independent deadline',()=>{
  const result=repeatDates({due_date:'2027-01-31',scheduled_at:new Date(2027,0,29,12).toISOString(),scheduled_has_time:false},'2027-02-07');
  assert.equal(result.due_date,'2027-02-07');
  assert.equal(localDate(result.scheduled_at),'2027-02-05');
  assert.equal(result.scheduled_has_time,false);
});

test('deadline-only and undated repeats do not invent a planned date',()=>{
  for(const data of [{due_date:'2027-01-10'},{}]){
    assert.deepEqual(repeatDates(data,'2027-01-11'),{due_date:'2027-01-11',scheduled_at:null,scheduled_has_time:false});
  }
});

test('legacy wall-clock recurrence uses the captured IANA zone across midnight and DST',()=>{
 const timed={repeat:'daily',scheduled_at:'2027-03-27T06:15:34.567Z',scheduled_has_time:true};
 const result=legacyOccurrence(timed,{now:'2027-03-27T21:59:00Z',zone:'Europe/Tallinn'});
 assert.deepEqual(result,{status:'next',patch:{due_date:null,scheduled_at:'2027-03-28T05:15:34.567Z',scheduled_has_time:true}});
 const next=legacyOccurrence({repeat:'daily'},{now:'2027-03-27T22:01:00Z',zone:'Europe/Tallinn'});
 assert.equal(next.patch.due_date,'2027-03-29');
});

test('legacy DST gaps and folds reject rather than normalize the next wall time',()=>{
 const gap=legacyOccurrence({repeat:'daily',scheduled_at:'2027-03-27T01:30:00Z',scheduled_has_time:true},{now:'2027-03-27T10:00:00Z',zone:'Europe/Tallinn'});
 const fold=legacyOccurrence({repeat:'daily',scheduled_at:'2027-10-30T00:30:00Z',scheduled_has_time:true},{now:'2027-10-30T10:00:00Z',zone:'Europe/Tallinn'});
 assert.deepEqual(gap,{status:'invalid',code:'unavailable_legacy_wall_time'});
 assert.deepEqual(fold,gap);
});
