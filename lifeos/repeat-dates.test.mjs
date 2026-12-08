import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repeatDates} from './ui/features/task-mutations/model/repeat-dates.mjs';
import {localDate} from './ui/config.mjs';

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
