import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoteDraftRegistry } from './ui/features/notes/note-draft-registry.mjs';
import { readNoteDrafts } from './ui/features/notes/note-draft-storage.mjs';

const id = 'los_'+'a'.repeat(32);
const record = (revision,body)=>({id,kind:'JournalEntry',title:'Note',revision,data:{body}});
function setup() {
  const values = new Map(), writes=[];
  const storage = {
    getItem:k=>values.get(k)??null,
    setItem:(k,v)=>values.set(k,v),
    removeItem:k=>values.delete(k),
  };
  let key=0;
  const options = {
    storage, eventTarget:null, schedule:()=>1, cancel:()=>{},
    key:()=> 'note_'+ ++key,
    request:(op,args)=>new Promise((resolve,reject)=>writes.push({op,args,resolve,reject})),
  };
  return {storage,writes,values,open:()=>createNoteDraftRegistry(options)};
}

test('reload restores exact unresolved request and subsequent typing without automatically replaying',async()=>{
  const {storage,writes,values,open}=setup();
  let r=open();
  let c=r.open(record(1,'original'));
  c.edit('first');
  const sent=c.save();
  c.edit('second');
  assert.equal(readNoteDrafts(storage)[0].checkpoint.body,'second');
  r.dispose();
  r=open();
  assert.equal(writes.length,1);
  assert.equal(r.getSnapshot().length,1);
  c=r.open(record(2,'first'));
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(c.getSnapshot().body,'second');
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await sent;
  const retry=c.save();
  assert.deepEqual(writes[1].args,writes[0].args);
  writes[1].resolve({record:record(2,'first')});
  await retry;
  const second=c.save();
  assert.equal(writes[2].args.expected_revision,2);
  assert.equal(writes[2].args.data.body,'second');
  writes[2].resolve({record:record(3,'second')});
  await second;
  assert.equal(c.getSnapshot().phase,'clean');
  assert.equal(values.size,0);
  r.dispose();
});

test('reload of dirty draft detects a newer remote body and does not overwrite',async()=>{
  const {storage,writes,open}=setup();
  let r=open();
  r.open(record(1,'old')).edit('local');
  r.dispose();
  r=open();
  const c=r.open(record(2,'remote'));
  assert.equal(c.getSnapshot().phase,'conflict');
  assert.equal(c.getSnapshot().body,'local');
  await c.save();
  assert.equal(writes.length,0);
  r.close(id);
  assert.equal(r.discard(id),true);
  assert.deepEqual(readNoteDrafts(storage),[]);
  r.dispose();
});

test('unavailable browser storage is surfaced without losing in-memory draft',()=>{
  const storage={getItem:()=>null,setItem:()=>{throw Error('quota')},removeItem:()=>{}};
  const r=createNoteDraftRegistry({storage,eventTarget:null,schedule:()=>1,cancel:()=>{}});
  const c=r.open(record(1,'old'));
  assert.equal(r.getStorageWarning(),false);
  c.edit('local draft');
  assert.equal(r.getStorageWarning(),true);
  assert.equal(c.getSnapshot().body,'local draft');
  c.edit('old');
  assert.equal(r.getStorageWarning(),false);
  r.dispose();
});

test('title-only unknown request survives reload exactly with later title and body drafts',async()=>{
  const {storage,writes,open}=setup();
  let r=open();
  let c=r.open(record(1,'old'));
  c.editTitle('First title');
  const sent=c.save();
  c.editTitle('Second title');
  c.edit('new body');
  const saved=readNoteDrafts(storage)[0].checkpoint;
  assert.equal(saved.confirmed.title,'Note');
  assert.equal(saved.title,'Second title');
  assert.deepEqual(saved.pending,writes[0].args);
  assert.equal(Object.hasOwn(saved.pending,'data'),false);
  r.dispose();
  r=open();
  c=r.open({...record(2,'old'),title:'First title'});
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(c.getSnapshot().title,'Second title');
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await sent;
  const replay=c.save();
  assert.deepEqual(writes[1].args,writes[0].args);
  writes[1].resolve({record:{...record(2,'old'),title:'First title'}});
  await replay;
  const next=c.save();
  assert.equal(writes[2].args.title,'Second title');
  assert.equal(writes[2].args.data.body,'new body');
  writes[2].resolve({record:{...record(3,'new body'),title:'Second title'}});
  await next;
  assert.deepEqual(readNoteDrafts(storage),[]);
  r.dispose();
});

test('legacy body-only checkpoint does not gain a title field on replay',async()=>{
  const {storage,writes,open}=setup();
  const old=record(1,'old');
  const pending={id,expected_revision:1,mutation_key:'legacy_key',data:{body:'sent'}};
  storage.setItem('lifeos.note-drafts.v1',JSON.stringify([{id,title:old.title,checkpoint:{
    confirmed:{id,kind:'JournalEntry',revision:1,data:{body:'old'}},
    body:'sent',phase:'unknown',error:'NETWORK_UNKNOWN',pending,
  }}]));
  const r=open();
  const c=r.open(record(2,'sent'));
  assert.equal(c.getSnapshot().title,'Note');
  assert.equal(c.getSnapshot().phase,'unknown');
  const replay=c.save();
  assert.deepEqual(writes[0].args,pending);
  writes[0].resolve({record:record(2,'sent')});
  await replay;
  assert.equal(c.getSnapshot().phase,'clean');
  assert.deepEqual(readNoteDrafts(storage),[]);
  r.dispose();
});

test('folder actions observe only dirty transitions and protected Markdown stays in memory',async()=>{
  const {open,writes,values}=setup();
  const registry=open();
  const controller=registry.open(record(1,'Original'),true);
  const seen=[];
  registry.subscribe(()=>seen.push([...registry.getDirtyIds()]));
  controller.edit('First');
  controller.edit('Second');
  assert.deepEqual(seen,[[id]]);
  assert.equal(values.size,0);
  const saved=controller.save();
  assert.equal(values.size,0);
  writes[0].resolve({record:record(2,'Second')});
  await saved;
  assert.deepEqual(seen,[[id],[]]);
  registry.dispose();
});

test('unlock after an offline privacy check cannot persist a newly private draft',async()=>{
  const {storage,writes,open}=setup();
  const registry=open();
  const original=record(1,'first');
  const controller=registry.open(original);
  controller.edit('pending');
  const sent=controller.save();
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await sent;
  registry.close(id);
  await registry.recheckAccess(async()=>{throw {code:'NETWORK_UNKNOWN'};});
  assert.deepEqual(registry.getSnapshot(),[{id,hidden:true}]);
  await registry.recheckAccess(async()=>({record:original}));
  assert.equal(registry.getSnapshot()[0].controller.getSnapshot().body,'pending');
  assert.deepEqual(readNoteDrafts(storage),[]);
  registry.open(original,false);
  assert.equal(readNoteDrafts(storage)[0].checkpoint.body,'pending');
  registry.dispose();
});

test('revoked drafts leave storage and recovery, then resume the same request after unlock',async()=>{
  const {storage,writes,open}=setup();
  const registry=open();
  const original=record(1,'first');
  const controller=registry.open(original);
  controller.edit('private draft');
  const sent=controller.save();
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await sent;
  assert.equal(readNoteDrafts(storage).length,1);
  let resolve;
  const stale=registry.recheckAccess(()=>new Promise(done=>{resolve=done;}));
  registry.close(id);
  assert.deepEqual(registry.getSnapshot(),[{id,hidden:true}]);
  assert.equal(readNoteDrafts(storage).length,0);
  await registry.recheckAccess(async()=>{throw {code:'NOT_FOUND'};});
  resolve({record:original});
  await stale;
  assert.deepEqual(registry.getSnapshot(),[{id,hidden:true}]);
  await registry.recheckAccess(async()=>({record:original}));
  assert.equal(registry.getSnapshot()[0].controller.getSnapshot().body,'private draft');
  assert.equal(readNoteDrafts(storage).length,0);
  const retry=registry.open(original,true).save();
  assert.deepEqual(writes[1].args,writes[0].args);
  writes[1].resolve({record:record(2,'private draft')});
  await retry;
  assert.equal(controller.getSnapshot().phase,'clean');
  registry.dispose();
});
