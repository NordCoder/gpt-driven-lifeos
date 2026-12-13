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
