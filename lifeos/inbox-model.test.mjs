import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectInbox } from './ui/pages/inbox/inbox-model.mjs';

const task = (id, data = {}, extra = {}) => ({ id, title: id, kind: 'Task', data, ...extra });
const capture = (id, data = {}, extra = {}) => ({ id, title: id, kind: 'Capture', data, ...extra });

test('Inbox ownership is project-based; area context does not remove a task', () => {
  const records = {
    Task: [task('root'),task('area',{}, {area_id:'a'}),task('planned',{scheduled_at:'2026-12-07T12:00:00Z'}),task('project',{}, {project_id:'p'}),task('done',{status:'Completed'}),task('cancelled',{status:'Cancelled'}),task('archived',{}, {archived_at:'date'})],
    Capture: [capture('idea'),capture('processed',{status:'Processed'}),capture('archived',{}, {archived_at:'date'})],
  };
  const state = selectInbox(records);
  assert.deepEqual(state.tasks.map(record=>record.id),['root','area','planned']);
  assert.deepEqual(state.captures.map(record=>record.id),['idea']);
  assert.equal(state.total,4);
  assert.equal(state.visibleCount,4);
  assert.equal(state.empty,null);
});

test('one empty-state decision handles tasks-only, captures-only and truly empty inbox', () => {
  assert.equal(selectInbox({Task:[task('root')]}).empty,null);
  assert.equal(selectInbox({Capture:[capture('idea')]}).empty,null);
  assert.equal(selectInbox({Task:[task('done',{status:'done'})],Capture:[capture('processed',{status:'processed'})]}).empty,'clear');
});

test('shared filtering searches both kinds without falsely claiming Inbox is clear', () => {
  const records={Task:[task('SQL',{labels:'backend'})],Capture:[capture('Idea',{body:'Study database'})]};
  assert.equal(selectInbox(records,' BACKEND ').visibleCount,1);
  assert.equal(selectInbox(records,'database').captures[0].id,'Idea');
  const none=selectInbox(records,'missing');
  assert.equal(none.visibleCount,0);
  assert.equal(none.total,2);
  assert.equal(none.empty,'filtered');
});

test('incomplete sources cannot prove that the Inbox is clear',()=>{
  for (const partial of [{Task:true},{Capture:true}]) {
    const empty=selectInbox({},'',partial);
    assert.equal(empty.incomplete,true);
    assert.equal(empty.empty,'partial');
    assert.equal(selectInbox({Task:[task('root')]},'',partial).empty,null);
  }
});
