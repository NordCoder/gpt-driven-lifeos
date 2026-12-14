import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoteCreation } from './ui/features/notes/note-create.mjs';
import { createFolderMutations } from './ui/features/notes/folder-mutations.mjs';
import { noteMutationPending, unresolvedNoteMutation } from './ui/features/notes/note-mutation-outcome.mjs';

test('note mutation outcome classification retains uncertainty after preflight denials', () => {
  for (const error of [null, new Error('lost'), {code:'NETWORK_UNKNOWN'}, {code:'OUTCOME_UNKNOWN'}])
    assert.equal(unresolvedNoteMutation(error), true);
  for (const code of ['AUTH_REQUIRED','ACCESS_DENIED','NOT_CONFIGURED','AUDIT_UNAVAILABLE',
    'DATABASE_UNAVAILABLE','IDEMPOTENCY_CONFLICT']) {
    assert.equal(unresolvedNoteMutation({code}), false);
    assert.equal(unresolvedNoteMutation({code}, true), true);
  }
  for(const code of ['REVISION_CONFLICT','INVALID_ARGUMENT'])
    assert.equal(unresolvedNoteMutation({code},true),false);
});

test('app-owned queues reject concurrent new structure mutations but permit exact recovery', async () => {
  const calls=[];
  let key=0;
  const options={storage:null,key:()=> 'ui_'+String(++key).padStart(32,'0'),
    request:(op,args)=>new Promise((resolve,reject)=>calls.push({op,args,resolve,reject}))};
  const notes=createNoteCreation({...options,canStart:()=>!noteMutationPending(folders.getSnapshot())});
  const folders=createFolderMutations({...options,canStart:()=>!noteMutationPending(notes.getSnapshot())});
  const first=folders.start('journal','create',{data:{folder:'Work'}});
  const fields={title:'Note',data:{date:'2026-12-13',folder:'Work'}};
  assert.equal(notes.start('journal',fields),undefined);
  calls[0].reject({code:'NETWORK_UNKNOWN'});
  await first;
  assert.equal(notes.start('journal',fields),undefined);
  const retry=folders.retry();
  assert.equal(calls[1].args,calls[0].args);
  calls[1].resolve({record:{...calls[1].args,id:'los_'+'a'.repeat(32),revision:1}});
  await retry;
  assert.equal(folders.getSnapshot().phase,'idle');
  const note=notes.start('journal',fields);
  assert.equal(folders.start('journal','create',{data:{folder:'Other'}}),undefined);
  calls[2].reject({code:'NETWORK_UNKNOWN'});
  await note;
  assert.equal(folders.start('journal','create',{data:{folder:'Other'}}),undefined);
  const recovery=notes.retry();
  assert.equal(calls[3].args,calls[2].args);
  calls[3].resolve({record:{...calls[3].args,id:'los_'+'b'.repeat(32),revision:1}});
  await recovery;
  assert.equal(notes.getSnapshot().phase,'created');
  const next=folders.start('journal','create',{data:{folder:'Other'}});
  calls[4].reject({code:'REVISION_CONFLICT'});
  await next;
  assert.equal(folders.getSnapshot().phase,'error');
  assert.equal(key,3);
});

test('privacy changes drop persisted intents and ignore late receipts until exact retry',async()=>{
  for (const creatingNote of [true,false]) {
    const calls=[],confirmed=[],values=new Map();
    const options={
      storage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},
      key:()=> 'ui_'+'7'.repeat(32),
      request:(op,args)=>new Promise(resolve=>calls.push({args,resolve})),
      onConfirmed:record=>confirmed.push(record),
    };
    const queue=creatingNote?createNoteCreation(options):createFolderMutations(options);
    const data={folder:'Work/Private'};
    const first=creatingNote?queue.start('journal',{title:'Pending',data}):queue.start('journal','create',{data});
    assert.equal(values.size,1);
    queue.invalidateAccess();
    assert.equal(values.size,0);
    const record={...calls[0].args,id:'los_'+'a'.repeat(32),revision:1};
    calls[0].resolve({record});
    await first;
    assert.equal(queue.getSnapshot().phase,'unknown');
    assert.deepEqual(confirmed,[]);
    assert.equal(values.size,0);
    const retry=queue.retry();
    assert.equal(calls[0].args,calls[1].args);
    assert.equal(values.size,0);
    calls[1].resolve({record});
    await retry;
    assert.deepEqual(confirmed,[record]);
  }
});
