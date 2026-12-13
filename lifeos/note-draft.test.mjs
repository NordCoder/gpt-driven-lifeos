import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoteSaveController } from './ui/features/notes/note-draft.mjs';

const id = 'los_' + 'a'.repeat(32);
const record = (revision, body, extra = {}) => ({
  id, kind: 'JournalEntry', revision, data: { body }, ...extra,
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a,b) => { resolve=a; reject=b; });
  return {promise,resolve,reject};
};
function fixture() {
  let nextKey = 0;
  let nextTimer = 0;
  const timers = new Map(), writes = [], receipts = [];
  const controller = createNoteSaveController(record(1,'original'), {
    key: () => 'note_' + ++nextKey,
    schedule: fn => { timers.set(++nextTimer,fn); return nextTimer; },
    cancel: token => timers.delete(token),
    request: (operation,args) => {
      const wait = deferred();
      writes.push({operation,args,...wait});
      return wait.promise;
    },
    onConfirmed: note => receipts.push(note),
  });
  return {controller,writes,timers,receipts};
}

test('debounces typing and serializes edits that arrive during an in-flight save', async () => {
  const {controller:c,writes,timers,receipts} = fixture();
  c.edit('first');
  c.edit('first **Markdown**');
  assert.equal(timers.size,1);
  assert.equal(writes.length,0);
  const a = c.save();
  assert.equal(timers.size,0);
  assert.deepEqual(writes[0].args, {
    id,expected_revision:1,mutation_key:'note_1',data:{body:'first **Markdown**'}
  });
  c.edit('second Кириллица');
  await c.save();
  assert.equal(writes.length,1);
  writes[0].resolve({record:record(2,'first **Markdown**')});
  await a;
  assert.equal(c.getSnapshot().body,'second Кириллица');
  assert.equal(c.getSnapshot().phase,'dirty');
  assert.equal(timers.size,1);
  const b = c.save();
  assert.equal(writes[1].args.expected_revision,2);
  assert.equal(writes[1].args.mutation_key,'note_2');
  writes[1].resolve({record:record(3,'second Кириллица')});
  await b;
  assert.equal(c.getSnapshot().phase,'clean');
  assert.equal(receipts.length,2);
});

test('lost response retains the exact request even after subsequent typing and reads',async () => {
  const {controller:c,writes,timers} = fixture();
  c.edit('submitted');
  const first=c.save();
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await first;
  assert.equal(c.getSnapshot().phase,'unknown');
  c.observe(record(2,'submitted'));
  c.edit('new draft');
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(timers.size,0);
  assert.equal(c.acceptRemote(record(2,'submitted')),false);
  const retry=c.save();
  assert.equal(writes[1].args,writes[0].args);
  writes[1].resolve({record:record(2,'submitted')});
  await retry;
  assert.equal(c.getSnapshot().phase,'dirty');
  assert.equal(c.getSnapshot().body,'new draft');
  const next=c.save();
  assert.equal(writes[2].args.expected_revision,2);
  assert.equal(writes[2].args.mutation_key,'note_2');
  writes[2].resolve({record:record(3,'new draft')});
  await next;
});

test('conflicts retain draft and cannot silently overwrite a newer document',async () => {
  const {controller:c,writes,timers} = fixture();
  c.edit('local');
  c.observe(record(2,'remote'));
  assert.equal(c.getSnapshot().phase,'conflict');
  assert.equal(c.getSnapshot().body,'local');
  assert.equal(timers.size,0);
  await c.save();
  assert.equal(writes.length,0);
  assert.equal(c.acceptRemote(record(1,'original')),false);
  assert.equal(c.acceptRemote(record(2,'remote')),true);
  assert.equal(c.getSnapshot().body,'remote');
  c.edit('next');
  const save=c.save();
  writes[0].reject({code:'REVISION_CONFLICT'});
  await save;
  assert.equal(c.getSnapshot().phase,'conflict');
  assert.equal(c.acceptRemote(record(2,'remote')),false);
  assert.equal(c.acceptRemote(record(3,'remote newer')),true);
  assert.equal(c.getSnapshot().phase,'clean');
});

test('metadata-only revisions are safe to adopt; an archived note blocks writes',async () => {
  const {controller:c,writes} = fixture();
  c.edit('local');
  c.observe(record(2,'original',{title:'Renamed'}));
  const save=c.save();
  assert.equal(writes[0].args.expected_revision,2);
  assert.deepEqual(Object.keys(writes[0].args.data),['body']);
  c.observe(record(4,'local',{archived_at:'2026-12-13'}));
  writes[0].resolve({record:record(3,'local',{title:'Renamed'})});
  await save;
  assert.equal(c.getSnapshot().phase,'conflict');
  await c.save();
  assert.equal(writes.length,1);
});

test('an older replay receipt cannot erase a remote body or a queued draft', async () => {
  const {controller:c,writes} = fixture();
  c.edit('sent');
  const first=c.save();
  c.edit('queued');
  c.observe(record(3,'remote newer'));
  writes[0].resolve({record:record(2,'sent')});
  await first;
  assert.equal(c.getSnapshot().body,'queued');
  assert.equal(c.getSnapshot().phase,'conflict');
});

test('invalid success receipts remain uncertain; definite errors require explicit retry',async () => {
  const {controller:c,writes,timers}=fixture();
  c.edit('draft');
  const first=c.save();
  writes[0].resolve({record:record(2,'unexpected')});
  await first;
  assert.equal(c.getSnapshot().phase,'unknown');
  const retry=c.save();
  assert.equal(writes[1].args,writes[0].args);
  writes[1].reject({code:'INVALID_ARGUMENT'});
  await retry;
  assert.equal(c.getSnapshot().phase,'error');
  assert.equal(timers.size,0);
  assert.equal(c.getSnapshot().body,'draft');
  const corrected=c.save();
  assert.notEqual(writes[2].args.mutation_key,writes[1].args.mutation_key);
  writes[2].resolve({record:record(2,'draft')});
  await corrected;
});

test('title and Markdown share one revision queue and exact replay', async () => {
  const {controller:c,writes} = fixture();
  c.editTitle('New title');
  c.edit('first body');
  const sent=c.save();
  assert.deepEqual(writes[0].args,{id,expected_revision:1,mutation_key:'note_1',title:'New title',data:{body:'first body'}});
  c.editTitle('Later title');
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await sent;
  const retry=c.save();
  assert.equal(writes[1].args,writes[0].args);
  writes[1].resolve({record:record(2,'first body',{title:'New title'})});
  await retry;
  assert.equal(c.getSnapshot().phase,'dirty');
  const next=c.save();
  assert.deepEqual(writes[2].args,{id,expected_revision:2,mutation_key:'note_2',title:'Later title'});
  writes[2].resolve({record:record(3,'first body',{title:'Later title'})});
  await next;
  assert.equal(c.getSnapshot().phase,'clean');
});

test('disjoint remote fields merge; competing titles conflict without losing local title',async()=>{
  const {controller:c,writes}=fixture();
  c.editTitle('Local title');
  c.observe(record(2,'remote body'));
  assert.equal(c.getSnapshot().body,'remote body');
  assert.equal(c.getSnapshot().title,'Local title');
  assert.equal(c.getSnapshot().phase,'dirty');
  c.observe(record(3,'remote body',{title:'Remote title'}));
  assert.equal(c.getSnapshot().phase,'conflict');
  await c.save();
  assert.equal(writes.length,0);
  assert.equal(c.getSnapshot().title,'Local title');
  assert.equal(c.acceptRemote(record(3,'remote body',{title:'Remote title'})),true);
  assert.equal(c.getSnapshot().title,'Remote title');
});

test('empty title is retained as a draft and never sent',async()=>{
  const {controller:c,writes}=fixture();
  c.observe(record(2,'original',{title:'Valid title'}));
  c.editTitle('   ');
  c.edit('retained body');
  await c.save();
  assert.equal(c.getSnapshot().error,'INVALID_TITLE');
  assert.equal(writes.length,0);
  c.editTitle('Corrected');
  const save=c.save();
  assert.equal(writes[0].args.title,'Corrected');
  assert.equal(writes[0].args.data.body,'retained body');
  writes[0].resolve({record:record(3,'retained body',{title:'Corrected'})});
  await save;
  assert.equal(c.getSnapshot().phase,'clean');
});

test('malformed receipts and replay preflight denials keep the original submitted patch', async () => {
  const {controller:c,writes} = fixture();
  c.edit('submitted');
  const sent=c.save();
  writes[0].resolve(null);
  await sent;
  assert.equal(c.getSnapshot().phase,'unknown');
  const retry=c.save();
  assert.equal(writes[1].args,writes[0].args);
  writes[1].reject({code:'AUTH_REQUIRED'});
  await retry;
  assert.equal(c.getSnapshot().phase,'unknown');
  const skippedRevision=c.save();
  assert.equal(writes[2].args,writes[0].args);
  writes[2].resolve({record:record(3,'submitted')});
  await skippedRevision;
  assert.equal(c.getSnapshot().phase,'unknown');
  const confirmed=c.save();
  assert.equal(writes[3].args,writes[0].args);
  writes[3].resolve({record:record(2,'submitted')});
  await confirmed;
  assert.equal(c.getSnapshot().phase,'clean');
});

test('receipt must preserve unsubmitted fields and explicitly confirm an empty body',async()=>{
  const {controller:c,writes}=fixture();
  c.editTitle('Title');
  const first=c.save();
  writes[0].resolve({record:record(2,'unexpected body',{title:'Title'})});
  await first;
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(c.getSnapshot().body,'original');
  const retry=c.save();
  assert.equal(writes[1].args,writes[0].args);
  writes[1].resolve({record:record(2,'original',{title:'Title'})});
  await retry;
  assert.equal(c.getSnapshot().phase,'clean');
  c.edit('');
  const clear=c.save();
  writes[2].resolve({record:{...record(3,'',{title:'Title'}),data:{}}});
  await clear;
  assert.equal(c.getSnapshot().phase,'unknown');
  const exact=c.save();
  assert.equal(writes[3].args,writes[2].args);
  writes[3].resolve({record:record(3,'',{title:'Title'})});
  await exact;
  assert.equal(c.getSnapshot().phase,'clean');
  assert.equal(c.getSnapshot().body,'');
});
