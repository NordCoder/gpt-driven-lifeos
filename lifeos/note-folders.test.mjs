import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError, count } from './test-fixture.mjs';
import { MAX_FOLDER_MOVE_RECORDS, noteFolderSource, noteDefaults } from './domain/journal.mjs';
import { blockedFolderMoves, buildFolderTree, emptyFolder, folderPath, planFolderMove } from './ui/features/notes/folder-tree.mjs';
import { createFolderMutations } from './ui/features/notes/folder-mutations.mjs';

const id = char => 'los_' + char.repeat(32);
const data = {date:'2026-12-13',body:'**Unchanged**'};

test('folder markers are scoped, revisioned and independently persistent', async () => {
  const f=fixture();
  const area=await f.create('Area','Area');
  const project=await f.create('Project','Project',{}, {area_id:area.id});
  const task=await f.create('Task','Task',{}, {project_id:project.id});
  const collection=await f.create('Collection','Subjects',{fields:[]});
  const subject=await f.create('CollectionRecord','Subject',{}, {collection_id:collection.id});
  for(const [type,ownerId] of [['journal',null],['area',area.id],['project',project.id],['task',task.id],['subject',subject.id]]){
    const defaults=noteDefaults(type,ownerId);
    const args={kind:'NoteFolder',title:'Empty',...defaults,data:{...defaults.data,folder:'Empty'},mutation_key:f.mutation()};
    const result=await f.call('create',args);
    assert.equal(result.status,'ok',JSON.stringify(result));
    assert.deepEqual((await f.call('list',{...noteFolderSource(type,ownerId),full:true})).items,[result.record]);
    const replay=await f.call('create',args);
    assert.equal(replay.replayed,true);
    assert.equal(replay.record.id,result.record.id);
    expectError(await f.call('create',{...args,mutation_key:f.mutation()}),'REVISION_CONFLICT');
    const changed=await f.update(result.record,{title:'Renamed',data:{folder:'Renamed'}});
    assert.equal(changed.id,result.record.id);
    const archive=await f.call('archive',{id:changed.id,expected_revision:changed.revision,mutation_key:f.mutation()});
    assert.equal(archive.status,'ok',JSON.stringify(archive));
    assert.deepEqual((await f.call('list',{...noteFolderSource(type,ownerId),full:true})).items,[]);
    const restored=await f.call('restore',{id:changed.id,expected_revision:archive.record.revision,mutation_key:f.mutation()});
    assert.equal(restored.status,'ok',JSON.stringify(restored));
    assert.equal(restored.record.data.folder,'Renamed');
  }
  expectError(await f.call('create',{kind:'NoteFolder',title:'bad',data:{folder:'../bad'},mutation_key:f.mutation()}),'INVALID_ARGUMENT');
  expectError(await f.call('create',{kind:'NoteFolder',title:'bad',data:{folder:'Different'},mutation_key:f.mutation()}),'INVALID_ARGUMENT');
  expectError(await f.call('create',{kind:'NoteFolder',title:'X',data:{folder:'X'},project_id:area.id,mutation_key:f.mutation()}),'INVALID_REFERENCE');
  expectError(await f.call('create',{kind:'NoteFolder',title:'X',data:{folder:'X',task_id:task.id},project_id:project.id,mutation_key:f.mutation()}),'INVALID_REFERENCE');
});

test('folder guard refuses occupied paths, including a concurrent child inserted before commit',async()=>{
  const f=fixture();
  const folder=await f.create('NoteFolder','A%',{folder:'A%'});
  const other=await f.create('JournalEntry','Other',{...data,folder:'A%2'});
  expectError(await f.call('update',{id:folder.id,expected_revision:folder.revision,mutation_key:f.mutation(),title:'A%2',data:{folder:'A%2'}}),'REVISION_CONFLICT');
  expectError(await f.call('update',{id:folder.id,expected_revision:folder.revision,mutation_key:f.mutation(),title:'Nested',data:{folder:'A%/Nested'}}),'INVALID_REFERENCE');
  const renamed=await f.update(folder,{title:'A%',data:{folder:'Other/A%'}});
  const child=await f.create('JournalEntry','Child',{...data,folder:'Other/A%/Nested'});
  const archive={id:renamed.id,expected_revision:renamed.revision,mutation_key:f.mutation()};
  const changes=count(f,'lifeos_changes');
  expectError(await f.call('archive',archive),'REVISION_CONFLICT');
  expectError(await f.call('update',{...archive,mutation_key:f.mutation(),title:'Moved',data:{folder:'Moved'}}),'REVISION_CONFLICT');
  assert.equal(count(f,'lifeos_changes'),changes);
  const moved=await f.update(child,{data:{folder:null}});
  assert.equal(moved.id,child.id);
  assert.equal(moved.data.body,data.body);
  const nested=await f.create('NoteFolder','Child',{folder:'Other/A%/Child'});
  expectError(await f.call('archive',archive),'REVISION_CONFLICT');
  assert.equal((await f.call('archive',{id:nested.id,expected_revision:nested.revision,mutation_key:f.mutation()})).status,'ok');
  f.fault.beforeBatch=async()=>{
    delete f.fault.beforeBatch;
    await f.create('JournalEntry','Concurrent child',{...data,folder:'Other/A%/New'});
  };
  expectError(await f.call('archive',archive),'REVISION_CONFLICT');
  assert.equal((await f.call('get',{id:renamed.id})).record.archived_at,null);
  assert.equal((await f.call('get',{id:other.id})).record.data.body,data.body);
});

test('unlocked folders follow the first and last live rows without guessing from hidden or partial data',()=>{
  const lock={path:'Work',locked:false};
  const item={id:id('a'),title:'Draft',data:{folder:'Work/Ideas'}};
  const similar={...item,id:id('b'),data:{folder:'Work2'}};
  const emptied=buildFolderTree([similar,{...item,archived_at:'2026-12-14'}],[],'name',[lock]);
  assert.equal(emptied.nodes.has(lock.path),false);
  assert.equal(emptied.locks[0].archived,true);
  for (const [notes,folders] of [[[item],[]],[[],[item]]]) {
    const restored=buildFolderTree(notes,folders,'name',emptied.locks,true);
    assert.equal(restored.locks[0].archived,false);
    assert.equal(restored.nodes.get(lock.path).privacy,restored.locks[0]);
  }
  assert.equal(buildFolderTree([],[],'name',[lock],true).nodes.get('Work').privacy,lock);
  const hidden={...lock,locked:true};
  assert.equal(buildFolderTree([],[],'name',[hidden]).nodes.get('Work').privacy,hidden);
});

test('tree merges legacy implicit paths and explicit empty folders without duplicate rows',()=>{
  const notes=[{id:id('a'),title:'Z',data:{folder:'Work/Ideas',date:'2026-12-01'}},{id:id('b'),title:'A',data:{folder:'Work/Ideas',date:'2026-12-02'}},{id:id('c'),title:'Root',data:{}}];
  const marker={id:id('d'),kind:'NoteFolder',data:{folder:'Work/Empty'}};
  const tree=buildFolderTree(notes,[marker],'name');
  assert.deepEqual(tree.root.children.map(x=>x.name),['Work']);
  assert.deepEqual(tree.nodes.get('Work').children.map(x=>x.name),['Empty','Ideas']);
  assert.deepEqual(tree.nodes.get('Work/Ideas').notes.map(x=>x.title),['A','Z']);
  assert.equal(tree.nodes.get('Work/Empty').marker,marker);
  assert.equal(emptyFolder(tree.nodes.get('Work/Empty')),true);
  assert.equal(emptyFolder(tree.nodes.get('Work')),false);
  assert.deepEqual(tree.root.notes.map(x=>x.title),['Root']);
  assert.equal(folderPath('Work','../bad'),null);
  assert.equal(folderPath('Work',' New '),'Work/New');
});

test('numbered notes, folders and move destinations follow the same natural order', () => {
  const notes = [
    { id: id('a'), title: 'Глава 10', data: { date: '2026-03-05' } },
    { id: id('b'), title: 'Глава 2', data: { date: '2026-03-03' } },
    { id: id('c'), title: 'Глава 1', data: { date: '2026-03-03' } },
    { id: id('d'), title: 'Глава 2', data: { date: '2026-03-03' } },
  ];
  const folders = ['Том 10', 'Том 2/Глава 10', 'Том 2/Глава 2'].map(folder => ({ data: { folder } }));
  const tree = buildFolderTree(notes, folders, 'name');
  assert.deepEqual(tree.root.notes.map(note => note.id), ['c', 'b', 'd', 'a'].map(id));
  assert.deepEqual(tree.root.children.map(child => child.name), ['Том 2', 'Том 10']);
  assert.deepEqual(tree.paths, ['Том 2', 'Том 2/Глава 2', 'Том 2/Глава 10', 'Том 10']);
  const byDate = buildFolderTree([...notes].reverse(), folders, 'date');
  assert.deepEqual(byDate.root.notes.map(note => note.id), ['a', 'c', 'b', 'd'].map(id));
});

test('folder retry survives route disposal and reload without changing the original intent',async()=>{
  const values=new Map();
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const calls=[];
  const confirmed=[];
  let n=0;
  const options={storage,key:()=> 'ui_'+String(++n).padStart(32,'0'),
    request:async(op,args)=>{
      calls.push({op,args});
      if(calls.length===1)throw {code:'NETWORK_UNKNOWN'};
      return {record:{id:id('a'),kind:'NoteFolder',title:'Empty',revision:1,data:{folder:'Empty'},project_id:id('b')}};
    },onConfirmed:r=>confirmed.push(r)};
  const scope='notes:project:'+id('b');
  let controller=createFolderMutations(options);
  await controller.start(scope,'create',{data:{folder:'Empty'}});
  assert.equal(controller.getSnapshot().phase,'unknown');
  assert.equal(controller.start(scope,'create',{data:{folder:'Other'}}),undefined);
  controller=createFolderMutations(options);
  assert.equal(controller.getSnapshot().phase,'unknown');
  assert.equal(calls.length,1);
  await controller.retry();
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(controller.getSnapshot().phase,'idle');
  assert.equal(confirmed.length,1);
  assert.equal(values.size,0);
});

const member = record => ({
  id:record.id, expected_revision:record.revision, kind:record.kind, folder:record.data.folder,
});
const intent = (f, records, source='Work', destination='Moved', scope={note_scope:'journal'}) => ({
  ...scope,source,destination,members:records.map(member),mutation_key:f.mutation(),
});

test('recursive rename preserves IDs, Markdown, folder markers, other vaults and grouped history',async()=>{
  const f=fixture();
  const project=await f.create('Project','Project');
  const scope={note_scope:'project',note_owner_id:project.id};
  const link={project_id:project.id};
  const root=await f.create('NoteFolder','Work',{folder:'Work'},link);
  const empty=await f.create('NoteFolder','Empty',{folder:'Work/Empty'},link);
  const note=await f.create('JournalEntry','Document',{...data,folder:'Work/Nested/Deep',tags:'x'},link);
  const nearby=await f.create('JournalEntry','Nearby',{...data,folder:'Work2'},link);
  const foreign=await f.create('JournalEntry','Foreign',{...data,folder:'Work/Nested'});
  const archived=await f.create('JournalEntry','Archived',{...data,folder:'Work/Nested'},link);
  await f.call('archive',{id:archived.id,expected_revision:archived.revision,mutation_key:f.mutation()});
  const args=intent(f,[root,empty,note],'Work','Elsewhere/Moved',scope);
  const result=await f.call('move_note_folder',args);
  assert.equal(result.status,'ok',JSON.stringify(result));
  assert.equal(result.records.length,3);
  const byId=new Map(result.records.map(r=>[r.id,r]));
  assert.equal(byId.get(root.id).title,'Moved');
  assert.equal(byId.get(empty.id).data.folder,'Elsewhere/Moved/Empty');
  assert.equal(byId.get(note.id).body_omitted,true);
  assert.deepEqual((await f.call('get',{id:note.id})).record.data,{...note.data,folder:'Elsewhere/Moved/Nested/Deep'});
  assert.equal(byId.get(note.id).title,note.title);
  assert.equal(byId.get(note.id).revision,note.revision+1);
  for(const record of [nearby,foreign,archived]){
    const saved=(await f.call('get',{id:record.id})).record;
    assert.equal(saved.data.folder,record.data.folder);
  }
  const history=await f.call('history',{id:note.id});
  assert.equal(history.items[0].before.data.folder,note.data.folder);
  assert.equal(history.items[0].after.body_omitted,true);
  assert.equal((await f.call('note_read',{id:note.id,revision:history.items[0].revision})).text,note.data.body);
  const replay=await f.call('move_note_folder',args);
  assert.equal(replay.replayed,true);
  assert.deepEqual(replay.records,result.records);
  expectError(await f.call('move_note_folder',{...args,destination:'Other'}),'IDEMPOTENCY_CONFLICT');
  assert.equal(count(f,'lifeos_change_groups'),1);
});

test('implicit paths move without marker; stale, incomplete and colliding plans fail closed',async()=>{
  const f=fixture();
  const one=await f.create('JournalEntry','One',{...data,folder:'Work/Ideas'});
  const two=await f.create('JournalEntry','Two',{...data,folder:'Work/Other'});
  const occupied=await f.create('NoteFolder','Empty',{folder:'Occupied/Empty'});
  expectError(await f.call('move_note_folder',intent(f,[one])),'REVISION_CONFLICT');
  expectError(await f.call('move_note_folder',intent(f,[one,two],'Work','Occupied')),'REVISION_CONFLICT');
  expectError(await f.call('move_note_folder',intent(f,[one,two],'Work','Work/Sub')),'INVALID_ARGUMENT');
  const newer=await f.update(one,{title:'One updated'});
  expectError(await f.call('move_note_folder',intent(f,[one,two])),'REVISION_CONFLICT');
  const result=await f.call('move_note_folder',intent(f,[newer,two]));
  assert.equal(result.status,'ok',JSON.stringify(result));
  assert.equal(result.records.find(r=>r.id===one.id).data.folder,'Moved/Ideas');
  assert.equal((await f.call('get',{id:occupied.id})).record.data.folder,'Occupied/Empty');
  assert.equal((await f.call('list',{kind:'NoteFolder'})).items.length,1);
});

test('source and destination races roll back every member and never create a partial receipt',async()=>{
  for(const folder of ['Work/Concurrent','Moved/Concurrent']){
    const f=fixture();
    const root=await f.create('NoteFolder','Work',{folder:'Work'});
    const child=await f.create('JournalEntry','Child',{...data,folder:'Work/Nested'});
    const args=intent(f,[root,child]);
    f.fault.beforeBatch=async()=>{
      delete f.fault.beforeBatch;
      await f.create('JournalEntry','Concurrent',{...data,folder});
    };
    expectError(await f.call('move_note_folder',args),'OUTCOME_UNKNOWN');
    assert.equal(count(f,'lifeos_change_groups'),0);
    for(const record of [root,child])assert.deepEqual((await f.call('get',{id:record.id})).record,record);
    expectError(await f.call('move_note_folder',args),'REVISION_CONFLICT');
  }
});

test('batch failure rolls back; lost post-commit receipt is recovered without moving twice',async()=>{
  const f=fixture();
  const root=await f.create('NoteFolder','Work',{folder:'Work'});
  const child=await f.create('JournalEntry','Child',{...data,folder:'Work'});
  const args=intent(f,[root,child]);
  f.fault.batchIndex=1;
  expectError(await f.call('move_note_folder',args),'OUTCOME_UNKNOWN');
  assert.deepEqual((await f.call('get',{id:root.id})).record,root);
  assert.equal(count(f,'lifeos_change_groups'),0);
  delete f.fault.batchIndex;
  f.fault.afterCommit=true;
  const result=await f.call('move_note_folder',args);
  delete f.fault.afterCommit;
  assert.equal(result.status,'ok',JSON.stringify(result));
  assert.equal(result.records.length,2);
  assert.equal(count(f,'lifeos_change_groups'),1);
  const replay=await f.call('move_note_folder',args);
  assert.deepEqual(replay.records,result.records);
  assert.equal(replay.replayed,true);
});

test('subtree planning includes hidden children and refuses unsaved documents',()=>{
  const root={id:id('a'),revision:1,kind:'NoteFolder',title:'Work',data:{folder:'Work'}};
  const note={id:id('b'),revision:3,kind:'JournalEntry',title:'Child',data:{folder:'Work/Deep'}};
  const tree=buildFolderTree([note],[root]);
  assert.deepEqual(planFolderMove(tree,'Work','New'),[member(root),member(note)]);
  assert.equal(planFolderMove(tree,'Work','Work/Deep/New'),null);
  assert.equal(planFolderMove(tree,'Work','New',i=>i===note.id),null);
});

test('group controller never merges incomplete receipts and retries exact arguments after reload',async()=>{
  const values=new Map();
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const root={id:id('a'),kind:'NoteFolder',title:'Work',revision:1,data:{folder:'Work'}};
  const note={id:id('b'),kind:'JournalEntry',title:'Child',revision:2,data:{folder:'Work/Deep',body:'Text'}};
  const records=[{...root,title:'New',revision:2,data:{folder:'New'}},{...note,revision:3,data:{...note.data,folder:'New/Deep'}}];
  const calls=[],confirmed=[];
  const options={storage,key:()=> 'ui_'+'1'.repeat(32),request:async(op,args)=>{
    calls.push({op,args});
    if(calls.length===1)return {records:[records[0]]};
    if(calls.length===2)return {records:[records[0],records[0]]};
    return {records};
  },onGroupConfirmed:rows=>confirmed.push(rows)};
  let c=createFolderMutations(options);
  await c.start('journal','move_note_folder',{source:'Work',destination:'New',members:[member(root),member(note)]});
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(confirmed.length,0);
  c=createFolderMutations(options);
  await c.retry();
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(confirmed.length,0);
  await c.retry();
  assert.deepEqual(calls[0],calls[1]);
  assert.deepEqual(calls[1],calls[2]);
  assert.deepEqual(confirmed,[records]);
  assert.equal(c.getSnapshot().phase,'idle');
  assert.equal(values.size,0);
});

test('folder move availability checks each record once, including hidden descendants', () => {
  const notes = Array.from({ length: MAX_FOLDER_MOVE_RECORDS }, (_, i) => ({
    id: 'note' + i, title: 'Note', data: { folder: 'Root/Full' },
  }));
  notes.push({ id: 'draft', title: 'Draft', data: { folder: 'Root/Second/Deep' } });
  const tree = buildFolderTree(notes, []);
  const checked = [];
  const blocked = blockedFolderMoves(tree, (id) => {
    checked.push(id);
    return id === 'draft';
  });
  assert.equal(checked.length, notes.length);
  assert.equal(new Set(checked).size, notes.length);
  assert.deepEqual(blocked, new Set(['Root/Second/Deep', 'Root/Second', 'Root']));
  assert.deepEqual(blockedFolderMoves(tree, () => false), new Set(['Root']));
});

function archiveIntent(f,records,source='Work') {
  return {note_scope:'journal',source,members:records.map(member),mutation_key:f.mutation()};
}

test('archive a complete tree only in its own scope, retain protection and restore original records',async()=>{
  const f=fixture();
  const area=await f.create('Area','Area');
  const root=await f.create('NoteFolder','Work',{folder:'Work'});
  const branch=await f.create('NoteFolder','Empty',{folder:'Work/Private/Empty'});
  const note=await f.create('JournalEntry','Private note',{...data,folder:'Work/Private/Implicit'});
  const other=await f.create('JournalEntry','Other',{...data,folder:'Work/Private'},{area_id:area.id});
  const nearby=await f.create('JournalEntry','Nearby',{...data,folder:'Work2'});
  const tab={headers:{'x-lifeos-session':crypto.randomUUID()}};
  const credentials={note_scope:'journal',path:'Work/Private',proof:'a'.repeat(64),salt:crypto.randomUUID()};
  const lock=action=>f.call('folder_lock',{...credentials,action},tab);
  assert.equal((await lock('set')).status,'ok');
  const args=archiveIntent(f,[root,branch,note]);
  expectError(await f.call('archive_note_folder',args,tab),'ACCESS_DENIED');
  assert.equal((await lock('unlock')).status,'ok');
  expectError(await f.call('archive_note_folder',args),'ACCESS_DENIED');
  expectError(await f.call('archive_note_folder',archiveIntent(f,[root,note]),tab),'REVISION_CONFLICT');
  f.fault.afterCommit=true;
  const result=await f.call('archive_note_folder',args,tab);
  delete f.fault.afterCommit;
  assert.equal(result.status,'ok',JSON.stringify(result));
  assert.equal(result.records.length,3);
  assert.ok(result.records.every(r=>r.archived_at&&r.revision===2));
  assert.equal((await f.call('archive_note_folder',args,tab)).replayed,true);
  expectError(await f.call('archive_note_folder',args),'NOT_FOUND');
  assert.equal(count(f,'lifeos_change_groups'),1);
  for(const record of [other,nearby])assert.deepEqual((await f.call('get',{id:record.id})).record,record);
  const folders=await f.call('list',{kind:'NoteFolder',note_scope:'journal'});
  assert.equal(folders.folder_locks[0].archived,true);
  assert.equal(buildFolderTree([],[],'name',folders.folder_locks).root.children.length,0);
  assert.deepEqual((await f.call('list',{kind:'JournalEntry',archived_only:true})).items,[]);
  for(const before of [root,branch,note]){
    const restored=await f.call('restore',{id:before.id,expected_revision:2,mutation_key:f.mutation()},tab);
    assert.deepEqual(restored.record?.data,before.data,JSON.stringify(restored));
  }
  expectError(await f.call('get',{id:note.id}),'NOT_FOUND');
  assert.equal((await f.call('get',{id:note.id},tab)).record.data.body,data.body);
});

test('folder archive aborts atomically on membership, revision or privacy changes during commit',async()=>{
  for(const race of ['insert','move','lock']){
    const f=fixture();
    const first=await f.create('JournalEntry','First',{...data,folder:'Work'});
    const second=await f.create('JournalEntry','Child',{...data,folder:'Work/Next'});
    f.fault.beforeBatch=async()=>{
      delete f.fault.beforeBatch;
      if(race==='insert')await f.create('JournalEntry','New',{...data,folder:'Work/Nested'});
      if(race==='move')await f.update(second,{data:{folder:'Outside'}});
      if(race==='lock')assert.equal((await f.call('folder_lock',{action:'set',note_scope:'journal',path:'Work/Next',proof:'b'.repeat(64),salt:crypto.randomUUID()})).status,'ok');
    };
    const args=archiveIntent(f,[first,second]);
    expectError(await f.call('archive_note_folder',args),'OUTCOME_UNKNOWN');
    assert.equal(count(f,'lifeos_change_groups'),0);
    assert.deepEqual((await f.call('get',{id:first.id})).record,first);
    expectError(await f.call('archive_note_folder',args),race==='lock'?'ACCESS_DENIED':'REVISION_CONFLICT');
  }
});

test('protected archive retries keep paths in memory and reject incomplete receipts',async()=>{
  const storage=new Map();
  const note={id:id('d'),kind:'JournalEntry',revision:4,data:{...data,folder:'Work/Hidden'}};
  const calls=[];
  const confirmed=[];
  const controller=createFolderMutations({
    storage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    key:()=> 'ui_'+'c'.repeat(32),
    request:async(op,args)=>{
      calls.push({op,args});
      return {records:[{...note,revision:5,archived_at:calls.length===1 ? null : '2026-03-01T10:00:00Z'}]};
    },
    onGroupConfirmed:records=>confirmed.push(...records),
  });
  await controller.start('journal','archive_note_folder',{source:'Work',members:[member(note)]},true);
  assert.equal(controller.getSnapshot().phase,'unknown');
  assert.equal(storage.size,0);
  assert.equal(confirmed.length,0);
  await controller.retry();
  assert.equal(controller.getSnapshot().phase,'idle');
  assert.equal(confirmed.length,1);
  assert.deepEqual(calls[0],calls[1]);
});

test('deleting one note replays the original archive after a lost response and checks identity',async()=>{
  const f=fixture();
  const note=await f.create('JournalEntry','Same title',data);
  const sibling=await f.create('JournalEntry','Same title',data);
  const calls=[], confirmed=[];
  const storage=new Map();
  const options={
    storage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    key:()=> 'ui_'+'7'.repeat(32),
    request:async(op,args)=>{
      calls.push({op,args});
      const result=await f.call(op,args);
      assert.equal(result.status,'ok');
      if(calls.length===1) throw {code:'NETWORK_UNKNOWN'};
      return calls.length===2 ? {record:{...result.record,id:sibling.id}} : result;
    },
    onGroupConfirmed:(records,scope)=>confirmed.push({records,scope}),
  };
  const controller=createFolderMutations(options);
  await controller.start('journal','archive_note',{id:note.id,expected_revision:note.revision});
  assert.equal(controller.getSnapshot().phase,'unknown');
  const recovered=createFolderMutations(options);
  await recovered.retry();
  assert.equal(recovered.getSnapshot().phase,'unknown');
  assert.equal(confirmed.length,0);
  await recovered.retry();
  assert.equal(recovered.getSnapshot().phase,'idle');
  assert.equal(storage.size,0);
  assert.equal(calls[0].op,'archive');
  assert.deepEqual(calls[1],calls[0]);
  assert.deepEqual(calls[2],calls[0]);
  const archived=(await f.call('get',{id:note.id})).record;
  assert.ok(archived.archived_at);
  assert.equal(archived.revision,note.revision+1);
  assert.deepEqual(confirmed,[{records:[archived],scope:'journal'}]);
  assert.deepEqual((await f.call('get',{id:sibling.id})).record,sibling);
});
