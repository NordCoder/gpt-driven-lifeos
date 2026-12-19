import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute, getRouteTitle, viewSupportsFilter } from './ui/app/navigation.mjs';
import { parseNotesRoute, notesRouteFor, isNotesRoute, notesExitRoute } from './ui/features/notes/notes-routes.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';
import { forgetView, mergeConfirmedRecords, rememberView } from './ui/app/model/record-cache.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';

const id = char => 'los_' + char.repeat(32);
const project = { kind: 'Project', id: id('a'), title: 'Project', area_id: id('b') };
const note = { id: id('c'), kind: 'JournalEntry', revision: 1, project_id: project.id, area_id: project.area_id, data: {body:''} };
const route = notesRouteFor(project);

test('document routes share only the latest unprotected index and reauthorize on entry', () => {
  const cache = new Map();
  const first = { noteSpaceRoute: route, records: { JournalEntry: [note] } };
  const sibling = { ...note, id: id('d') };
  const renamed = { ...note, title: 'Updated', revision: 2 };
  const next = { ...first, records: { JournalEntry: [renamed, sibling] } };
  rememberView(cache, 'inbox', { records: { Task: [] } });
  rememberView(cache, 'note:' + note.id, first);
  rememberView(cache, 'note:' + sibling.id, next);
  assert.deepEqual([...cache.keys()], ['inbox', route]);
  assert.equal(cache.get(route), next);
  forgetView(cache, 'note:' + note.id);
  assert.deepEqual([...cache.keys()], ['inbox']);
  for (const locked of [false, true]) {
    rememberView(cache, route, first);
    rememberView(cache, 'note:' + sibling.id, { ...next, folderLocks: [{ path: 'Folder', locked }] });
    assert.equal(cache.has(route), false);
    assert.equal(cache.has('note:' + sibling.id), false);
  }
});

test('contextual note routes use stable owner IDs and reject malformed input', () => {
  assert.equal(route, 'notes:project:' + project.id);
  assert.equal(normalizeRoute('#' + route), route);
  assert.equal(getRouteTitle(route), 'Notes');
  assert.equal(viewSupportsFilter(route), true);
  assert.deepEqual(parseNotesRoute(route), { type: 'project', ownerId: project.id });
  for (const invalid of ['notes:goal:' + project.id, 'notes:project:../secret', route + ':extra'])
    assert.equal(normalizeRoute(invalid), 'home');
  assert.equal(notesRouteFor({kind:'Goal',id:project.id}), null);
});

test('scoped reads filter before loading records and refuse wrong-kind owners', async () => {
  const sources = [];
  const list = async source => {
    sources.push(source);
    return { items: source.kind==='NoteFolder' ? [] : [note], partial: true };
  };
  const request = async (op, args) => {
    assert.equal(op, 'get');
    assert.equal(args.id, project.id);
    return { record: project };
  };
  const snapshot = await queryView(route, { request, list });
  assert.equal(snapshot.noteOwner, project);
  assert.equal(snapshot.noteAreaId, project.area_id);
  assert.deepEqual(snapshot.records.JournalEntry, [note]);
  assert.equal(snapshot.partial.JournalEntry, true);
  assert.deepEqual(sources, [
    {kind:'JournalEntry',note_scope:'project',note_owner_id:project.id},
    {kind:'NoteFolder',note_scope:'project',note_owner_id:project.id},
  ]);
  await queryView('journal', { list, request: () => assert.fail('Journal has no owner') });
  assert.deepEqual(sources.slice(-2),[
    {kind:'JournalEntry',note_scope:'journal'},
    {kind:'NoteFolder',note_scope:'journal'},
  ]);
  await assert.rejects(queryView(route, {list,request:async()=>({record:{...project,kind:'Task'}})}),
    {code:'NOTE_SPACE_UNAVAILABLE'});
});

test('confirmed note changes never leak between journal, project and task spaces', () => {
  const diary = {...note, id:id('d'), project_id:null, area_id:null};
  const moved = {...note, revision:2, data:{task_id:id('e')}};
  const rows = {JournalEntry:[note]};
  assert.deepEqual(mergeConfirmedRecords(rows,[diary],route).JournalEntry,[note]);
  assert.deepEqual(mergeConfirmedRecords(rows,[moved],route).JournalEntry,[]);
  assert.deepEqual(mergeConfirmedRecords({JournalEntry:[]},[moved], 'notes:task:'+id('e')).JournalEntry,[moved]);
  assert.deepEqual(mergeConfirmedRecords({JournalEntry:[diary]},[note],'journal').JournalEntry,[diary]);
  assert.deepEqual(mergeConfirmedRecords({JournalEntry:[diary]},[{...diary, revision:2, project_id:project.id}],'journal').JournalEntry,[]);
  assert.deepEqual(mergeConfirmedRecords({JournalEntry:[moved]},[note], 'notes:task:'+id('e')).JournalEntry,[moved]);
});

test('contextual creation inherits exact owner, area and folder without rewriting explicit defaults', () => {
  const result = resolveEditorContext({
    kind:'JournalEntry', active:route, selectedNoteOwner:project, noteAreaId:project.area_id,
    defaults:{data:{folder:'Work/Ideas',tags:'project'}},now:new Date('2026-12-13T12:00:00Z'),
  });
  assert.equal(result.defaults.project_id, project.id);
  assert.equal(result.defaults.area_id,project.area_id);
  assert.equal(result.defaults.data.folder,'Work/Ideas');
  assert.equal(result.defaults.data.tags,'project');
  assert.equal(result.defaults.data.date,'2026-12-13');
  const task = {kind:'Task',id:id('f'),area_id:project.area_id};
  const taskNote = resolveEditorContext({
    active:notesRouteFor(task),selectedNoteOwner:task,noteAreaId:task.area_id,
    defaults:{data:{folder:'Reading'}},
  });
  assert.equal(taskNote.kind,'JournalEntry');
  assert.equal(taskNote.defaults.data.task_id,task.id);
  assert.equal(taskNote.defaults.area_id,task.area_id);
});

test('direct project document loads its owner and sibling notes without cross-scope data', async () => {
  const sibling = {...note, id:id('d')};
  const foreign = {...note, id:id('e'), project_id:null, area_id:null};
  const older = {...note, revision:0};
  const direct = 'note:'+note.id;
  const snapshot = await queryView(direct, {
    request:async(op,args)=> {
      assert.equal(op,'get');
      return {record: args.id===note.id ? note : project};
    },
    list:async source=>{
      if(source.kind==='NoteFolder')return {items:[],partial:false};
      assert.deepEqual(source,{kind:'JournalEntry',note_scope:'project',note_owner_id:project.id});
      return {items:[older,sibling,foreign],partial:false};
    },
  });
  assert.equal(snapshot.noteSpaceRoute,route);
  assert.equal(snapshot.noteOwner,project);
  assert.deepEqual(snapshot.records.JournalEntry,[note,sibling]);
  const merged=mergeConfirmedRecords(snapshot.records,[{...sibling,revision:2},foreign],direct,snapshot.noteSpaceRoute);
  assert.deepEqual(merged.JournalEntry,[note,{...sibling,revision:2}]);
  assert.deepEqual(mergeConfirmedRecords(merged,[{...sibling,revision:3,project_id:null,area_id:null}],direct,route).JournalEntry,[note]);
});

test('notes shell routes and context exit are deterministic', () => {
  assert.equal(isNotesRoute('journal'),true);
  assert.equal(isNotesRoute(route),true);
  assert.equal(isNotesRoute('note:'+note.id),true);
  assert.equal(isNotesRoute('project:'+project.id),false);
  assert.equal(notesExitRoute(route,project),'project:'+project.id);
  assert.equal(notesExitRoute(route,{...project,archived_at:'now'}),'browse');
  assert.equal(notesExitRoute('journal',null),'browse');
  const task={kind:'Task',id:id('f'),project_id:project.id,data:{}};
  assert.equal(notesExitRoute(notesRouteFor(task),task),'project:'+project.id);
  assert.equal(notesExitRoute(notesRouteFor(task),{...task,project_id:null}),'inbox');
});

test('locked paths win over stale note and marker snapshots, including partial direct links',async()=>{
  const locked={...note,data:{folder:'Hidden/Child',body:'hidden'}};
  const sibling={...note,id:id('d'),data:{folder:'Hidden2'}};
  const marker={...locked,kind:'NoteFolder',id:id('f')};
  const list=async source=>source.kind==='NoteFolder'
    ? {items:[marker],folder_locks:[{path:'Hidden',locked:true}],partial:false}
    : {items:[locked,sibling],partial:true};
  const request=async (_,args)=>({record:args.id===project.id ? project : locked});
  const result=await queryView(route,{list,request});
  assert.deepEqual(result.records.JournalEntry,[sibling]);
  assert.deepEqual(result.records.NoteFolder,[]);
  await assert.rejects(queryView('note:'+locked.id,{list,request}),{code:'NOTE_UNAVAILABLE'});
});
