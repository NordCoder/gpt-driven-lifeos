import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError, count } from './test-fixture.mjs';
import { noteFolderSource, noteDefaults } from './domain/journal.mjs';
import { buildFolderTree, emptyFolder, folderPath } from './ui/features/notes/folder-tree.mjs';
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
