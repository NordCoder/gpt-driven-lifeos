import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectInbox } from './ui/pages/inbox/inbox-model.mjs';

const task = (id, data = {}, extra = {}) => ({ id, title: id, kind: 'Task', data, ...extra });

test('Inbox contains only open unassigned tasks', () => {
  const records = {
    Task: [task('root'),task('area',{}, {area_id:'a'}),task('subject',{subject_id:'s'}),task('section',{section_id:'s'}),task('planned',{scheduled_at:'2026-12-07T12:00:00Z'}),task('project',{}, {project_id:'p'}),task('done',{status:'Completed'}),task('cancelled',{status:'Cancelled'}),task('archived',{}, {archived_at:'date'})],
    Capture: [{id:'legacy',kind:'Capture',title:'Old idea',data:{status:'new'}}],
  };
  const state = selectInbox(records);
  assert.deepEqual(state.tasks.map(record=>record.id),['root','section','planned']);
  assert.equal(state.total,3);
  assert.equal(state.visibleCount,3);
  assert.equal(state.empty,null);
  assert.equal(selectInbox({Capture:records.Capture}).empty,'clear');
});

test('filtering and partial states do not falsely claim an empty inbox', () => {
  const records={Task:[task('SQL',{labels:'backend'})]};
  assert.equal(selectInbox(records,' BACKEND ').visibleCount,1);
  assert.equal(selectInbox(records,'missing').empty,'filtered');
  assert.equal(selectInbox({},'',{Task:true}).empty,'partial');
  assert.equal(selectInbox(records,'',{Task:true}).empty,null);
});
