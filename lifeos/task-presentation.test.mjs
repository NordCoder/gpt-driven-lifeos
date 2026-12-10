import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelColor, taskDates, taskDestination, taskDurationLabel, taskLabels, taskPriority, taskRecordDates } from './ui/entities/task/presentation.mjs';
import { completionExitDelay } from './ui/features/task-mutations/completion-motion.mjs';

test('task metadata omits empty labels and normalizes duplicate labels', () => {
  assert.deepEqual(taskLabels(' work, , study, work '), ['work', 'study']);
  assert.deepEqual(taskLabels(null), []);
  assert.equal(labelColor('Study'), labelColor('study'));
  assert.equal(labelColor('e\u0301'), labelColor('é'));
  assert.equal(taskPriority('arbitrary'), 'normal');
});

test('deadline and schedule are independent; both past dates are overdue', () => {
  assert.deepEqual(taskDates({}), []);
  const dates = taskDates({ due_date: '2000-01-03', scheduled_at: '2000-01-02T12:00:00Z' }, new Date(2026, 11, 7, 12));
  assert.equal(dates.length, 2);
  assert.equal(dates[0].key, 'deadline');
  assert.equal(dates[0].tone, 'overdue');
  assert.equal(dates[1].key, 'scheduled');
  assert.equal(dates[1].tone, 'overdue');
});

test('reduced motion skips exit delay', () => {
  assert.equal(completionExitDelay(true), 0);
  assert.equal(completionExitDelay(false), 180);
});


// Fixed local wall-clock date avoids testing relative time against the CI clock.
test('date colors distinguish tomorrow and the next seven days', async () => {
  const { dueTone } = await import('./ui/entities/task/dates.mjs');
  const now = new Date(2026, 11, 7, 12);
  for (const [date, tone] of [
    ['2026-12-06', 'overdue'],
    ['2026-12-07', 'today'],
    ['2026-12-08', 'tomorrow'],
    ['2026-12-09', 'soon'],
    ['2026-12-14', 'soon'],
    ['2026-12-15', 'far'],
  ]) assert.equal(dueTone(date, now), tone);
});


test('shared labels stay compact and distinguish deadlines from planned dates', () => {
  const now = new Date(2026, 11, 7, 12);
  const dates = taskDates({ due_date: '2026-12-06', scheduled_at: new Date(2026, 11, 8, 12).toISOString() }, now);
  assert.deepEqual(dates.map(({key,label,tone}) => [key,label,tone]), [['deadline','Yesterday','overdue'],['scheduled','Tomorrow','tomorrow']]);
  assert.equal(taskDates({due_date:'2026-12-14'},now)[0].label,'Monday');
  assert.equal(taskDates({due_date:'2027-01-02'},now)[0].label,'2 Jan 2027');
  assert.equal(taskDates({scheduled_at:new Date(2026,11,6,12).toISOString()},now)[0].tone,'overdue');
});

test('overdue dates are evaluated independently by local calendar day', () => {
  const now = new Date(2026, 11, 7, 18);
  const old = new Date(2026, 11, 6, 12).toISOString();
  const morning = new Date(2026, 11, 7, 9).toISOString();
  const later = new Date(2026, 11, 15, 12).toISOString();
  assert.deepEqual(taskDates({ due_date: '2026-12-08', scheduled_at: old }, now).map(d => d.tone), ['tomorrow', 'overdue']);
  assert.deepEqual(taskDates({ due_date: '2026-12-06', scheduled_at: later }, now).map(d => d.tone), ['overdue', 'far']);
  assert.equal(taskDates({ scheduled_at: morning, scheduled_has_time: true }, now)[0].tone, 'today');
});

test('completed, cancelled and archived tasks retain dates without urgency colors', () => {
  const now = new Date(2026, 11, 7, 12);
  const data = { due_date: '2026-12-06', scheduled_at: new Date(2026, 11, 8, 12).toISOString() };
  const labels = taskDates(data, now).map(d => d.label);
  for (const status of ['done', 'completed', 'DONE', 'cancelled']) {
    const dates = taskRecordDates({ data: { ...data, status } }, now);
    assert.deepEqual(dates.map(d => d.tone), ['far', 'far']);
    assert.deepEqual(dates.map(d => d.label), labels);
  }
  assert.deepEqual(taskRecordDates({ data, archived_at: now.toISOString() }, now).map(d => d.tone), ['far', 'far']);
  for (const status of ['todo', 'doing', 'blocked']) {
    assert.deepEqual(taskDates({ ...data, status }, now).map(d => d.tone), ['overdue', 'tomorrow']);
  }
});

test('task destination distinguishes project, area, subject and unscoped Inbox', () => {
  const catalog = {Project: [{id:'p',title:'Work'}],Area:[{id:'a',title:'Study'}]};
  const sections = [{id:'s',title:'Next'}];
  assert.deepEqual(taskDestination({project_id:'p',area_id:'a',data:{section_id:'s'}},catalog,sections),
    {kind:'project',label:'Work / Next'});
  assert.deepEqual(taskDestination({area_id:'a',data:{subject_id:'subject'}},catalog,sections),
    {kind:'area',label:'Study'});
  assert.deepEqual(taskDestination({data:{subject_id:'subject'}},catalog,sections),
    {kind:'subject',label:'Subject'});
  assert.deepEqual(taskDestination({project_id:'missing'},catalog,sections),
    {kind:'project',label:'Project'});
  assert.deepEqual(taskDestination({data:{}},catalog,sections),{kind:'inbox',label:'Inbox'});
});

test('duration labels stay compact and preserve older long estimates', () => {
  for (const [minutes, label] of [[45,'45m'],[60,'1h'],[90,'1h 30m'],[1440,'24h'],[10080,'168h']])
    assert.equal(taskDurationLabel(minutes),label);
  for (const invalid of [null,undefined,0,-1,1.5,NaN,'90',10081])
    assert.equal(taskDurationLabel(invalid),'');
});
