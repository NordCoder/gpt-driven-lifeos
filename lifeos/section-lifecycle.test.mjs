import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSectionLifecycleJournal} from './ui/features/task-sections/useSectionLifecycle.mjs';

test('section lifecycle retries the exact mutation after the record disappears from its original route',async()=>{
  const requests=[], notices=[];
  let snapshot, refreshes=0;
  const journal=createSectionLifecycleJournal({
    send:async(action,args)=>{
      requests.push({action,args});
      if(requests.length===1)throw Object.assign(new Error('lost receipt'),{code:'NETWORK_UNKNOWN'});
    },
    publish:value=>{snapshot=value;},
    refresh:async()=>{refreshes++;},
    onNotice:value=>notices.push(value),
  });
  const record={id:'section',title:'Archived group',revision:4};
  assert.equal(await journal.change('archive',{record,mutation_key:'archive_original'}),false);
  assert.equal(snapshot.get(record.id).phase,'unknown');
  assert.equal(await journal.change('restore',{record:{...record,revision:5}}),false);
  assert.equal(requests.length,1);
  assert.equal(await journal.retry(record.id),true);
  assert.deepEqual(requests,[{action:'archive',args:{id:'section',expected_revision:4,mutation_key:'archive_original'}},{action:'archive',args:{id:'section',expected_revision:4,mutation_key:'archive_original'}}]);
  assert.equal(snapshot.size,0);
  assert.equal(refreshes,2);
  assert.equal(notices.at(-1),'Section archived');
});

test('section lifecycle coalesces rapid gestures and releases definite failures',async()=>{
  let resolveSend,snapshot;
  const journal=createSectionLifecycleJournal({
    send:()=>new Promise(resolve=>{resolveSend=resolve;}),
    publish:value=>{snapshot=value;},
    refresh:async()=>{},
    onNotice:()=>{},
  });
  const record={id:'section',revision:1,title:'Group'};
  const first=journal.change('restore',{record,mutation_key:'restore_original'});
  assert.equal(snapshot.get(record.id).phase,'saving');
  assert.equal(await journal.change('restore',{record}),false);
  assert.equal(await journal.retry(record.id),false);
  resolveSend();
  assert.equal(await first,true);
  assert.equal(snapshot.size,0);

  const failed=createSectionLifecycleJournal({
    send:async()=>{throw Object.assign(new Error('stale'),{code:'REVISION_CONFLICT'});},
    publish:value=>{snapshot=value;},
    refresh:async()=>{},
    onNotice:()=>{},
  });
  await assert.rejects(failed.change('archive',{record,mutation_key:'stale_key'}),{code:'REVISION_CONFLICT'});
  assert.equal(snapshot.size,0);
});
