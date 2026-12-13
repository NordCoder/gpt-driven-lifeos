import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,count,expectError} from './test-fixture.mjs'
import {nextOccurrence} from './domain/recurrence.mjs'

const rule=(extra={})=>({version:1,unit:'day',interval:3,basis:'scheduled',anchor:'2020-01-01',zone:'UTC',time:null,...extra})
const taskData=(extra={})=>({recurrence:rule(),scheduled_at:'2020-01-01T12:00:00.000Z',scheduled_has_time:false,due_date:'2027-12-31',...extra})
const complete=(f,row,key=f.mutation())=>f.call('complete_tree',{id:row.id,expected_revision:row.revision,mutation_key:key})
const restore=(f,row,key=f.mutation())=>f.call('restore_tree',{id:row.id,expected_revision:row.revision,mutation_key:key})

test('structured recurrence creates one successor atomically with a stable receipt and independent deadline',async()=>{
 const f=fixture(),project=await f.create('Project','Project'),section=await f.create('Section','Section',{scope_type:'project',scope_id:project.id})
 const root=await f.create('Task','Recurring',taskData({section_id:section.id,priority:'high'}),{project_id:project.id})
 const child=await f.create('Task','Child',{parent_id:root.id})
 const key=f.mutation(),done=await complete(f,root,key)
 assert.equal(done.status,'ok',JSON.stringify(done))
 assert.equal(done.records.length,3)
 const original=done.records.find(r=>r.id===root.id),next=done.records.find(r=>r.id!==root.id&&r.id!==child.id)
 assert.equal(original.data.status,'done')
 assert.equal(done.records.find(r=>r.id===child.id).data.status,'done')
 assert.equal(next.data.status,'todo')
 assert.equal(next.data.due_date,root.data.due_date)
 assert.equal(next.data.scheduled_at,nextOccurrence(root.data.recurrence,{currentAt:root.data.scheduled_at,completedAt:original.data.completed_at}).at)
 assert.deepEqual(next.data.recurrence,root.data.recurrence)
 assert.equal(next.project_id,project.id)
 assert.equal(next.data.section_id,section.id)
 assert.equal(next.data.priority,'high')
 assert.equal(next.revision,1)
 assert.equal(count(f,'lifeos_records'),5)
 const replay=await complete(f,root,key)
 assert.equal(replay.replayed,true)
 assert.deepEqual(replay.records,done.records)
 assert.equal(count(f,'lifeos_records'),5)
 const h=await f.call('history',{id:next.id})
 assert.equal(h.items[0].before,null)
 assert.deepEqual(h.items[0].after,next)
 const activity=await f.call('activity',{limit:50})
 assert.ok(activity.items.some(g=>g.changes.some(c=>c.record_id===next.id&&c.before===null)))
 const undone=await restore(f,original)
 assert.equal(undone.status,'ok',JSON.stringify(undone))
 assert.equal(undone.records.find(r=>r.id===root.id).data.status,'todo')
 assert.equal(undone.records.find(r=>r.id===child.id).data.status,'todo')
 assert.ok(undone.records.find(r=>r.id===next.id).archived_at)
 const again=await complete(f,undone.records.find(r=>r.id===root.id))
 assert.equal(again.status,'ok',JSON.stringify(again))
 const active=(await f.call('list',{kind:'Task',query:'Recurring',full:true})).items.filter(r=>r.data.status==='todo')
 assert.equal(active.length,1)
 assert.notEqual(active[0].id,next.id)
})

test('failure at any write boundary cannot leave an orphan successor',async()=>{
 for(const index of [0,1,2,3,4]){
  const f=fixture(),root=await f.create('Task','Recurring',taskData())
  f.fault.batchIndex=index
  expectError(await complete(f,root),'OUTCOME_UNKNOWN')
  assert.equal(count(f,'lifeos_records'),1)
  assert.equal(count(f,'lifeos_change_groups'),0)
  assert.equal((await f.call('get',{id:root.id})).record.data.status,'todo')
 }
})

test('lost committed response is reconciled to the exact original successor',async()=>{
 const f=fixture(),root=await f.create('Task','Recurring',taskData()),key=f.mutation()
 f.fault.afterCommit=true
 const done=await complete(f,root,key)
 assert.equal(done.status,'ok',JSON.stringify(done))
 f.fault.afterCommit=false
 const replay=await complete(f,root,key)
 assert.equal(replay.replayed,true)
 assert.deepEqual(replay.records,done.records)
 assert.equal(count(f,'lifeos_records'),2)
})

test('concurrent root revision or topology changes roll back the successor',async()=>{
 for(const change of ['revision','child']){
  const f=fixture(),root=await f.create('Task','Recurring',taskData())
  let injected=false
  f.fault.beforeBatch=async()=>{
   if(injected)return
   injected=true
   if(change==='revision')f.sqlite.prepare('UPDATE lifeos_records SET revision=revision+1 WHERE id=?').run(root.id)
   else await f.create('Task','Concurrent child',{parent_id:root.id})
  }
  expectError(await complete(f,root),'OUTCOME_UNKNOWN')
  assert.equal(count(f,'lifeos_change_groups'),0)
  assert.equal((await f.call('get',{id:root.id})).record.data.status,'todo')
  assert.equal(count(f,'lifeos_records'),change==='revision'?1:2)
 }
})

test('undo refuses a modified successor or newly attached child',async()=>{
 for(const change of ['revision','child','concurrent child']){
  const f=fixture(),root=await f.create('Task','Recurring',taskData())
  const done=await complete(f,root)
  assert.equal(done.status,'ok')
  const [original,next]=done.records
  if(change==='revision')await f.update(next,{title:'Edited successor'})
  if(change==='child')await f.create('Task','New child',{parent_id:next.id})
  if(change==='concurrent child'){
   let injected=false
   f.fault.beforeBatch=async()=>{if(injected)return;injected=true;await f.create('Task','New child',{parent_id:next.id})}
  }
  expectError(await restore(f,original),change==='concurrent child'?'OUTCOME_UNKNOWN':'REVISION_CONFLICT')
  assert.equal((await f.call('get',{id:root.id})).record.data.status,'done')
  assert.equal((await f.call('get',{id:next.id})).record.archived_at,null)
 }
})

test('exhausted rule completes without successor and can be undone',async()=>{
 const f=fixture(),root=await f.create('Task','Expired',taskData({recurrence:rule({until:'2020-01-01'})}))
 const done=await complete(f,root)
 assert.equal(done.status,'ok')
 assert.equal(done.records.length,1)
 assert.equal(count(f,'lifeos_records'),1)
 assert.equal((await restore(f,done.records[0])).status,'ok')
})

test('structured recurrence validation rejects malformed rules and legacy or routine overlap',async()=>{
 const f=fixture()
 for(const data of [
  taskData({recurrence:rule({version:2})}),
  taskData({recurrence:rule({interval:0})}),
  taskData({recurrence:rule({zone:'Invalid/Zone'})}),
  taskData({repeat:'daily'}),
  taskData({scheduled_at:null}),
  taskData({routine_date:'2020-01-01'}),
 ]){
  expectError(await f.call('create',{kind:'Task',title:'Invalid',data,mutation_key:f.mutation()}),'INVALID_ARGUMENT')
 }
 assert.equal(count(f,'lifeos_records'),0)
})

test('direct status edits cannot bypass recurrence lifecycle or erase a completed rule',async()=>{
 const f=fixture(),root=await f.create('Task','Recurring',taskData())
 const update=(r,data)=>f.call('update',{id:r.id,expected_revision:r.revision,mutation_key:f.mutation(),data})
 expectError(await update(root,{status:'done'}),'INVALID_STATE')
 expectError(await update(root,{status:'completed',recurrence:null}),'INVALID_STATE')
 const done=await complete(f,root)
 const original=done.records[0]
 expectError(await update(original,{status:'todo'}),'INVALID_STATE')
 expectError(await update(original,{recurrence:null}),'INVALID_STATE')
 assert.equal((await restore(f,original)).status,'ok')
})

test('recurring child must complete independently and its successor remains a sibling',async()=>{
 const f=fixture(),parent=await f.create('Task','Parent'),root=await f.create('Task','Recurring child',taskData({parent_id:parent.id}))
 expectError(await complete(f,parent),'INVALID_STATE')
 assert.equal(count(f,'lifeos_change_groups'),0)
 const done=await complete(f,root)
 assert.equal(done.status,'ok',JSON.stringify(done))
 assert.equal(done.records[1].data.parent_id,parent.id)
 assert.equal((await f.call('get',{id:parent.id})).record.data.status,'todo')
})

test('archived section is not inherited; a concurrent archive rolls back all writes',async()=>{
 for(const concurrent of [false,true]){
  const f=fixture(),project=await f.create('Project','Project'),section=await f.create('Section','Section',{scope_type:'project',scope_id:project.id})
  const root=await f.create('Task','Recurring',taskData({section_id:section.id}),{project_id:project.id})
  const archive=()=>f.call('archive',{id:section.id,expected_revision:section.revision,mutation_key:f.mutation()})
  if(!concurrent)assert.equal((await archive()).status,'ok')
  else {
   let injected=false
   f.fault.beforeBatch=async()=>{if(injected)return;injected=true;assert.equal((await archive()).status,'ok')}
  }
  const done=await complete(f,root)
  if(concurrent){
   expectError(done,'OUTCOME_UNKNOWN')
   assert.equal((await f.call('get',{id:root.id})).record.data.status,'todo')
   assert.equal(count(f,'lifeos_records'),3)
  }else{
   assert.equal(done.status,'ok',JSON.stringify(done))
   assert.equal(done.records[1].data.section_id,null)
   assert.equal(done.records[1].project_id,project.id)
  }
 }
})

const legacyComplete=(f,row,key=f.mutation(),zone='UTC')=>f.call('complete_tree',{id:row.id,expected_revision:row.revision,mutation_key:key,legacy_zone:zone})
const legacyReopen=(f,row)=>f.call('restore_tree',{id:row.id,expected_revision:row.revision,mutation_key:f.mutation(),legacy_reopen:true})

// Simulate receipts created by the historical client, without re-enabling its
// unsafe public create operation. The original task is deliberately untouched.
function historicalSplitReceipt(f,root,successor){
 const prior=f.sqlite.prepare('SELECT mutation_key,request_id FROM lifeos_changes WHERE record_id=? AND revision=1').get(successor.id)
 const key='repeat_'+root.id+'_'+root.revision
 f.sqlite.prepare('UPDATE lifeos_changes SET mutation_key=? WHERE request_id=?').run(key,prior.request_id)
 f.sqlite.prepare('UPDATE lifeos_mutation_keys SET mutation_key=? WHERE request_id=?').run(key,prior.request_id)
}

test('legacy repeat completes and undoes atomically without changing its stored cadence or date gap',async()=>{
 const f=fixture(),root=await f.create('Task','Legacy Sunday',{repeat:'каждое вс',due_date:'2090-01-15',scheduled_at:'2090-01-13T08:12:34.567Z',scheduled_has_time:true})
 const child=await f.create('Task','Child',{parent_id:root.id}),key=f.mutation()
 const done=await legacyComplete(f,root,key,'Europe/Tallinn')
 assert.equal(done.status,'ok',JSON.stringify(done))
 assert.equal(done.records.length,3)
 const original=done.records.find(r=>r.id===root.id),next=done.records.find(r=>r.id!==root.id&&r.id!==child.id)
 const expected=new Date(root.data.due_date+'T12:00:00Z')
 expected.setUTCDate(expected.getUTCDate()+((7-expected.getUTCDay())%7||7))
 const delta=(+expected-Date.parse(root.data.due_date+'T12:00:00Z'))/86400000
 assert.equal(next.data.due_date,expected.toISOString().slice(0,10))
 assert.equal(next.data.scheduled_at,new Date(Date.parse(root.data.scheduled_at)+delta*86400000).toISOString())
 assert.equal(next.data.repeat,root.data.repeat)
 assert.equal(next.data.recurrence,undefined)
 assert.equal(next.data.scheduled_has_time,true)
 assert.equal(original.data.status,'done')
 assert.equal(done.records.find(r=>r.id===child.id).data.status,'done')
 const replay=await legacyComplete(f,root,key,'Europe/Tallinn')
 assert.equal(replay.replayed,true)
 assert.deepEqual(replay.records,done.records)
 assert.equal(count(f,'lifeos_records'),3)
 expectError(await f.call('update',{id:original.id,expected_revision:original.revision,mutation_key:f.mutation(),data:{status:'todo'}}),'INVALID_STATE')
 expectError(await f.call('update',{id:original.id,expected_revision:original.revision,mutation_key:f.mutation(),data:{repeat:null}}),'INVALID_STATE')
 const undone=await legacyReopen(f,original)
 assert.equal(undone.status,'ok',JSON.stringify(undone))
 assert.equal(undone.records.find(r=>r.id===root.id).data.status,'todo')
 assert.equal(undone.records.find(r=>r.id===child.id).data.status,'todo')
 assert.ok(undone.records.find(r=>r.id===next.id).archived_at)
 const again=await legacyComplete(f,undone.records.find(r=>r.id===root.id))
 assert.equal(again.status,'ok')
 assert.notEqual(again.records.at(-1).id,next.id)
})

test('legacy completion rolls back all writes and lost responses replay the same successor',async()=>{
 for(const index of [0,1,2,3,4]){
  const f=fixture(),root=await f.create('Task','Legacy',{repeat:'daily',due_date:'2090-01-01'})
  f.fault.batchIndex=index
  expectError(await legacyComplete(f,root),'OUTCOME_UNKNOWN')
  assert.equal(count(f,'lifeos_records'),1)
  assert.equal(count(f,'lifeos_change_groups'),0)
  assert.equal((await f.call('get',{id:root.id})).record.data.status,'todo')
 }
 const f=fixture(),root=await f.create('Task','Legacy',{repeat:'weekly'}),key=f.mutation()
 f.fault.afterCommit=true
 const done=await legacyComplete(f,root,key)
 assert.equal(done.status,'ok',JSON.stringify(done))
 f.fault.afterCommit=false
 const replay=await legacyComplete(f,root,key)
 assert.equal(replay.replayed,true)
 assert.deepEqual(replay.records,done.records)
 assert.equal(count(f,'lifeos_records'),2)
})

test('legacy recurrence rejects invalid zones/rules and stale split writes before mutation',async()=>{
 const f=fixture(),root=await f.create('Task','Legacy',{repeat:'daily',due_date:'2090-01-01'})
 expectError(await complete(f,root),'INVALID_ARGUMENT')
 expectError(await legacyComplete(f,root,f.mutation(),'Invalid/Zone'),'INVALID_ARGUMENT')
 expectError(await f.call('create',{kind:'Task',title:'Stale client',data:{repeat:'daily'},mutation_key:'repeat_'+root.id+'_'+root.revision}),'INVALID_STATE')
 expectError(await f.call('update',{id:root.id,expected_revision:root.revision,mutation_key:f.mutation(),data:{status:'done'}}),'INVALID_STATE')
 const invalid=await f.create('Task','Invalid rule',{repeat:'every 3 days'})
 const rejected=await legacyComplete(f,invalid)
 expectError(rejected,'INVALID_STATE')
 assert.equal(rejected.error.field,'recurrence.unsupported_legacy_rule')
 assert.equal(count(f,'lifeos_change_groups'),0)
 assert.equal(count(f,'lifeos_records'),2)
})

test('historical unpaired successor blocks atomic completion even after the root is edited',async()=>{
 const f=fixture(),root=await f.create('Task','Old root',{repeat:'weekly'}),successor=await f.create('Task','Old successor',{repeat:'weekly'})
 historicalSplitReceipt(f,root,successor)
 const changed=await f.update(root,{title:'Edited old root'})
 const result=await legacyComplete(f,changed)
 expectError(result,'INVALID_STATE')
 assert.equal(result.error.field,'recurrence.historical_successor')
 assert.equal(count(f,'lifeos_records'),2)
 assert.equal(count(f,'lifeos_change_groups'),0)
})

test('old imported completed legacy root can reopen only without a known split successor',async()=>{
 const f=fixture(),root=await f.create('Task','Imported',{repeat:'daily',status:'done',completed_at:'2026-01-01T10:00:00Z'})
 const reopened=await legacyReopen(f,root)
 assert.equal(reopened.status,'ok')
 assert.equal(reopened.records.length,1)
 assert.equal(reopened.records[0].data.status,'todo')
 assert.equal(reopened.records[0].data.completed_at,null)
 const old=await f.create('Task','Historical',{repeat:'weekly',status:'done'})
 const successor=await f.create('Task','Old successor',{repeat:'weekly'})
 historicalSplitReceipt(f,old,successor)
 const denied=await legacyReopen(f,old)
 expectError(denied,'INVALID_STATE')
 assert.equal(denied.error.field,'recurrence.historical_successor')
})

test('legacy recurring descendants and modified successor cannot be silently completed or undone',async()=>{
 const f=fixture(),parent=await f.create('Task','Parent'),root=await f.create('Task','Legacy child',{repeat:'daily',parent_id:parent.id})
 const blocked=await complete(f,parent)
 expectError(blocked,'INVALID_STATE')
 assert.equal(blocked.error.field,'recurrence.descendant')
 const done=await legacyComplete(f,root)
 assert.equal(done.status,'ok')
 const [original,next]=done.records
 assert.equal(next.data.parent_id,parent.id)
 await f.update(next,{title:'Changed successor'})
 expectError(await legacyReopen(f,original),'REVISION_CONFLICT')
 assert.equal((await f.call('get',{id:root.id})).record.data.status,'done')
})
