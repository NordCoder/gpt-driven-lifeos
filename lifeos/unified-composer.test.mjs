import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scheduleAtTime, scheduleAtDay } from './ui/shared/lib/planning-dates.mjs';
import { placePopover } from './ui/features/task-editor/ui/popover-placement.mjs';
import { taskDates } from './ui/entities/task/presentation.mjs';
import { validateData } from './schema.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';

test('explicit clock time is independent from deadline and date-only scheduling', () => {
  const scheduled_at = scheduleAtTime('2027-01-05','09:15');
  assert.equal(scheduled_at, new Date(2027,0,5,9,15).toISOString());
  assert.equal(scheduleAtTime('2027-02-30','09:15'), null);
  assert.equal(scheduleAtTime('2027-01-05','24:00'), null);
  const data = {scheduled_at, scheduled_has_time:true, due_date:'2027-01-06'};
  assert.ok(validateData('Task',data));
  assert.equal(taskDates(data)[1].time,'09:15');
  assert.equal(taskDates({...data,scheduled_has_time:false})[1].time,undefined);
  assert.equal(scheduleAtDay('2027-01-06',scheduled_at),new Date(2027,0,6,9,15).toISOString());
  assert.equal(resolveEditorContext({active:'inbox'}).kind,'Task');
});

test('popover flips near the bottom and clamps within a short or narrow viewport', () => {
  const viewport={left:0,top:0,width:400,height:600};
  const panel={width:280,height:300};
  assert.equal(placePopover({left:10,top:20,bottom:48},panel,viewport).top,56);
  assert.equal(placePopover({left:350,top:540,bottom:568},panel,viewport).top,232);
  const clamped=placePopover({left:350,top:260,bottom:300},{...panel,height:1000},viewport);
  assert.ok(clamped.left>=8 && clamped.left+panel.width<=392);
  assert.ok(clamped.top>=8 && clamped.top+clamped.maxHeight<=592);
});
