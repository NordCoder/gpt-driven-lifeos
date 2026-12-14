import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,expectError} from './test-fixture.mjs';
import {createNoteCreation} from './ui/features/notes/note-create.mjs';

test('empty Markdown documents can be created and cleared; other required bodies remain required', async()=>{
  const f=fixture();
  const data={date:'2026-12-13',body:''};
  const note=await f.create('JournalEntry','Empty note',data);
  assert.equal(note.data.body,'');
  const written=await f.update(note,{data:{body:'**content**'}});
  const cleared=await f.update(written,{data:{body:''}});
  assert.equal(cleared.data.body,'');
  expectError(await f.call('create',{kind:'JournalEntry',title:'Missing body',data:{date:data.date},mutation_key:f.mutation()}),'INVALID_ARGUMENT');
  expectError(await f.call('create',{kind:'Capture',title:'Empty capture',data:{body:''},mutation_key:f.mutation()}),'INVALID_ARGUMENT');
});

test('inline creation reuses original request after lost response and reload',async()=>{
  const id='los_'+'a'.repeat(32),scope='notes:project:'+id;
  const values=new Map(),calls=[];
  let counter=0;
  const options={
    storage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},
    key:()=> 'ui_'+String(++counter).padStart(32,'0'),
    request:(op,args)=>new Promise((resolve,reject)=>calls.push({op,args,resolve,reject}))
  };
  let c=createNoteCreation(options);
  const first=c.start(scope,{title:'Note',project_id:id,data:{date:'2026-12-13'}});
  calls[0].reject({code:'NETWORK_UNKNOWN'});
  await first;
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(c.start(scope,{title:'Duplicate',project_id:id}),undefined);
  c=createNoteCreation(options);
  assert.equal(c.getSnapshot().phase,'unknown');
  const retry=c.retry();
  assert.deepEqual(calls[0].args,calls[1].args);
  const record={...calls[0].args,id:'los_'+'b'.repeat(32),revision:1};
  calls[1].resolve({record});
  await retry;
  assert.equal(c.getSnapshot().record,record);
  assert.equal(values.size,0);
});

test('invalid creation receipts cannot replace the original immutable intent',async()=>{
  const calls=[];
  const id='los_'+'a'.repeat(32);
  const c=createNoteCreation({storage:null,key:()=> 'ui_'+'1'.repeat(32),
    request:(op,args)=>new Promise((resolve,reject)=>calls.push({op,args,resolve,reject}))});
  const first=c.start('journal',{title:'Original',data:{date:'2026-12-13',folder:'Work'}});
  const args=calls[0].args;
  assert.ok(Object.isFrozen(args)&&Object.isFrozen(args.data));
  calls[0].resolve({record:{...args,id,revision:1,data:{...args.data,folder:'Other'}}});
  await first;
  assert.equal(c.getSnapshot().phase,'unknown');
  const retry=c.retry();
  assert.equal(calls[1].args,args);
  calls[1].reject({code:'ACCESS_DENIED'});
  await retry;
  assert.equal(c.getSnapshot().phase,'unknown');
  const final=c.retry();
  assert.equal(calls[2].args,args);
  calls[2].resolve({record:{...args,id,revision:1}});
  await final;
  assert.equal(c.getSnapshot().phase,'created');
});

test('protected note creation keeps the exact retry in memory without persisting private fields',async()=>{
  const stored=[],calls=[];
  const c=createNoteCreation({
    storage:{setItem:(k,v)=>stored.push(v),getItem:()=>null,removeItem:()=>{}},
    key:()=> 'ui_'+'2'.repeat(32),
    request:async(op,args)=>{calls.push(args);throw {code:'NETWORK_UNKNOWN'}},
  });
  await c.start('journal',{title:'Private',data:{folder:'Private/Sub',tags:'personal'}},{privateNote:true});
  await c.retry();
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(calls.length,2);
  assert.equal(calls[0],calls[1]);
  assert.deepEqual(stored,[]);
});
