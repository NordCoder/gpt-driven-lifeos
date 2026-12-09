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
