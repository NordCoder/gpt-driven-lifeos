import { only, key, id, integer, fail, bytes, MAX_PAGE_BYTES } from '../schema.mjs'
import { digest, now } from '../persistence/identity.mjs'
import { first, all, q } from '../persistence/d1.mjs'
import { getRecord, columns, toRecord } from '../persistence/records.mjs'
import { insertSuccessor, planSuccessor } from './task-recurrence.mjs'
import { makeClock } from '../ui/entities/task/intent/calendar.mjs'

const treeSql="WITH RECURSIVE tree(id) AS (SELECT ? UNION SELECT child.id FROM lifeos_records child JOIN tree p ON json_extract(child.data_json,'$.parent_id')=p.id WHERE child.kind='Task') ";
const openTask=r=>!r.archived_at&&!['done','completed','cancelled'].includes(String(r.data.status||'').toLowerCase());

async function groupReceipt(db,mutationKey,hash,rootId,requestId){
 const saved=await first(db,'SELECT request_id,intent_hash,changes_json FROM lifeos_change_groups WHERE mutation_key=?',[mutationKey]);
 if(!saved)return null;
 if(saved.intent_hash!==hash)throw fail('IDEMPOTENCY_CONFLICT','mutation_key');
 const replayed=saved.request_id!==requestId;
 return {value:{records:JSON.parse(saved.changes_json).map(x=>x.after),mutation_request_id:saved.request_id,replayed},target:rootId,replayed,committed:!replayed};
}

export async function latestRootCompletion(db,rootId){
 const prior=await first(db,"SELECT g.changes_json FROM lifeos_change_groups g JOIN lifeos_requests req ON req.id=g.request_id AND req.operation='complete_tree' WHERE req.target_id=? AND EXISTS(SELECT 1 FROM json_each(g.changes_json) j WHERE json_extract(j.value,'$.after.id')=? AND json_extract(j.value,'$.after.data.status')='done' AND lower(coalesce(json_extract(j.value,'$.before.data.status'),'todo')) NOT IN ('done','completed')) ORDER BY (SELECT MAX(json_extract(j.value,'$.after.revision')) FROM json_each(g.changes_json) j WHERE json_extract(j.value,'$.after.id')=?) DESC LIMIT 1",[rootId,rootId,rootId]);
 return prior?JSON.parse(prior.changes_json):null
}
export const hasCreatedOccurrence=changes=>Boolean(changes?.some(change=>change.before===null))

// Historical split writes have an exact reserved key. An orphan from a
// previously interrupted completion must be reviewed, not silently cloned.
export async function unpairedLegacyWrite(db,rootId){
 const prefix='repeat_'+rootId+'_';
 return Boolean(await first(db,`SELECT c.record_id FROM lifeos_changes c
 WHERE substr(c.mutation_key,1,?)=? AND NOT EXISTS (
  SELECT 1 FROM lifeos_change_groups g JOIN lifeos_requests req ON req.id=g.request_id
  JOIN json_each(g.changes_json) j
  WHERE req.operation='complete_tree' AND req.target_id=?
  AND json_extract(j.value,'$.before.id')=?
  AND json_extract(j.value,'$.before.revision')=CAST(substr(c.mutation_key,?) AS INTEGER)
  AND json_extract(j.value,'$.after.data.status')='done'
 ) LIMIT 1`,[prefix.length,prefix,rootId,rootId,prefix.length+1]))
}
export async function historicalLegacySuccessor(db,root,changes){
 const prior=changes?.find(change=>change.after.id===root.id)
 const revision=prior?.before?.revision
 return Boolean(revision&&await first(db,'SELECT record_id FROM lifeos_changes WHERE mutation_key=?',['repeat_'+root.id+'_'+revision]))||
  await unpairedLegacyWrite(db,root.id)
}

export async function treeMutation(db,op,args,request_id){
 only(args,['mutation_key','id','expected_revision',...(op==='complete_tree'?['legacy_zone']:['legacy_reopen'])]);
 const mutationKey=key(args.mutation_key),hash=await digest({op,args}),rootId=id(args.id);
 const replay=await groupReceipt(db,mutationKey,hash,rootId,request_id);if(replay)return replay;
 if(await first(db,'SELECT request_id FROM lifeos_changes WHERE mutation_key=?',[mutationKey]))throw fail('IDEMPOTENCY_CONFLICT','mutation_key');
 const root=await getRecord(db,rootId);
 if(!root)throw fail('NOT_FOUND');
 if(root.kind!=='Task')throw fail('INVALID_ARGUMENT','id');
 if(root.revision!==integer(args.expected_revision,'expected_revision'))throw fail('REVISION_CONFLICT');
 if(root.archived_at)throw fail('INVALID_STATE');
 const legacy=Boolean(root.data.repeat&&!root.data.recurrence);
 if(op==='complete_tree'&&legacy){
  if(typeof args.legacy_zone!=='string'||!args.legacy_zone||args.legacy_zone.length>100)throw fail('INVALID_ARGUMENT','legacy_zone');
  try{makeClock({now:'2026-01-01T00:00:00Z',zone:args.legacy_zone})}catch{throw fail('INVALID_ARGUMENT','legacy_zone')}
  if(await unpairedLegacyWrite(db,rootId))throw fail('INVALID_STATE','recurrence.historical_successor');
 }else if(Object.hasOwn(args,'legacy_zone'))throw fail('INVALID_ARGUMENT','legacy_zone');
 if(Object.hasOwn(args,'legacy_reopen')&&(!legacy||args.legacy_reopen!==true))throw fail('INVALID_ARGUMENT','legacy_reopen');
 const restoreSources=new Map(),createdIds=[];let targets=[],snapshot=null;
 if(op==='restore_tree'){
  // Restore exactly the group initiated at this root, never a containing
  // ancestor group just because its receipt happens to include this task.
  const prior=await latestRootCompletion(db,rootId);
  if(legacy&&!hasCreatedOccurrence(prior)){
   // An old completed record may have been imported or completed by the
   // split-write client. Reopen just the root only if no old successor is
   // recorded. Never pretend that an old split write is an atomic undo.
   if(args.legacy_reopen!==true||!['done','completed'].includes(String(root.data.status||'').toLowerCase()))throw fail('INVALID_STATE');
   if(await historicalLegacySuccessor(db,root,prior))throw fail('INVALID_STATE','recurrence.historical_successor');
   targets.push(root);
   restoreSources.set(rootId,{...root,data:{...root.data,status:'todo',completed_at:null}});
  }else{
   if(!prior)throw fail('INVALID_STATE');
   for(const change of prior){
   const current=await getRecord(db,change.after.id);
   if(!current||current.revision!==change.after.revision)throw fail('REVISION_CONFLICT');
   if(change.before===null){
    // Undo archives the created occurrence; never delete it or discard later children.
    if(await first(db,"SELECT id FROM lifeos_records WHERE kind='Task' AND json_extract(data_json,'$.parent_id')=? LIMIT 1",[current.id]))throw fail('REVISION_CONFLICT');
    createdIds.push(current.id);
   }
   targets.push(current);restoreSources.set(current.id,change.before);
   }
  }
 }else{
  // Read only descendants of this root, including terminal/archived nodes
  // that might connect open grandchildren. UNION terminates imported cycles.
  snapshot=(await all(db,treeSql+'SELECT '+columns+' FROM lifeos_records WHERE id IN (SELECT id FROM tree) ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,id LIMIT 251',[rootId,rootId])).map(toRecord);
  if(snapshot.length>250)throw fail('LIMIT_EXCEEDED');
  if(snapshot[0]?.revision!==root.revision)throw fail('REVISION_CONFLICT');
  if(root.data.parent_id&&snapshot.some(row=>row.id===root.data.parent_id))throw fail('INVALID_STATE','parent_id');
  targets=snapshot.filter(openTask);
  // Recurrent descendants are independent series. Complete them explicitly
  // rather than silently ending them as part of an ancestor completion.
  if(targets.some(row=>row.id!==root.id&&(row.data.recurrence||row.data.repeat)))throw fail('INVALID_STATE','recurrence.descendant');
 }
 if(!targets.length)throw fail('INVALID_STATE');
 if(targets.length>50)throw fail('LIMIT_EXCEEDED');
 const timestamp=now(),changes=targets.map(prev=>{
  const original=restoreSources.get(prev.id);
  const after={...prev,revision:prev.revision+1,updated_at:timestamp,archived_at:original===null?timestamp:original?original.archived_at:prev.archived_at,data:op==='complete_tree'?{...prev.data,status:'done',completed_at:timestamp}:original===null?prev.data:original.data};
  return {before:prev,after};
 });
 const successor=op==='complete_tree'&&openTask(root)&&(root.data.recurrence||legacy)?await planSuccessor(db,root,timestamp,args.legacy_zone):null;
 if(successor){
  if(changes.length>=50)throw fail('LIMIT_EXCEEDED');
  changes.push(successor.change);
 }
 const payload=JSON.stringify(changes);
 if(bytes(payload)>MAX_PAGE_BYTES)throw fail('LIMIT_EXCEEDED');
 const statements=changes.map(({after,before})=>before===null?insertSuccessor(db,successor,request_id):q(db,'UPDATE lifeos_records SET data_json=?,revision=?,updated_at=?,archived_at=?,last_request_id=? WHERE id=? AND revision=?',[JSON.stringify(after.data),after.revision,timestamp,after.archived_at,request_id,after.id,before.revision]));
 statements.push(q(db,'INSERT INTO lifeos_mutation_keys(mutation_key,request_id) VALUES(?,?)',[mutationKey,request_id]));
 const ids=JSON.stringify(changes.map(({after})=>after.id));
 const revisions=new Map(changes.map(({after})=>[after.id,after.revision]));
 const expected=snapshot?JSON.stringify(snapshot.map(row=>({id:row.id,revision:revisions.get(row.id)??row.revision}))):null;
 // A NOT NULL group receipt gates the whole transaction. Verify even
 // unchanged members and topology, so an archived/completed intermediary
 // cannot move a grandchild into or out of this operation concurrently.
 const verify=snapshot?` AND (SELECT COUNT(*) FROM tree)=?
 AND NOT EXISTS (SELECT 1 FROM json_each(?) j LEFT JOIN lifeos_records r ON r.id=json_extract(j.value,'$.id')
 WHERE r.id IS NULL OR r.revision<>json_extract(j.value,'$.revision') OR r.id NOT IN (SELECT id FROM tree))`:'';
 const noNewChildren=createdIds.length?" AND NOT EXISTS (SELECT 1 FROM lifeos_records child WHERE child.kind='Task' AND json_extract(child.data_json,'$.parent_id') IN (SELECT value FROM json_each(?)))":'';
 const sql=(snapshot?treeSql:'')+`INSERT INTO lifeos_change_groups(request_id,mutation_key,intent_hash,changes_json,created_at)
 SELECT ?,?,?,CASE WHEN (SELECT COUNT(*) FROM lifeos_records WHERE last_request_id=? AND id IN (SELECT value FROM json_each(?)))=?`+verify+noNewChildren+`
 AND NOT EXISTS (SELECT 1 FROM lifeos_changes WHERE mutation_key=?) THEN ? ELSE NULL END,?`;
 statements.push(q(db,sql,[...(snapshot?[rootId]:[]),request_id,mutationKey,hash,request_id,ids,changes.length,...(snapshot?[snapshot.length,expected]:[]),...(createdIds.length?[JSON.stringify(createdIds)]:[]),mutationKey,payload,timestamp]));
 statements.push(q(db,"UPDATE lifeos_requests SET finished_at=?,outcome='ok',target_id=?,result_count=?,target_ids_json=? WHERE id=? AND outcome='started'",[timestamp,rootId,changes.length,ids,request_id]));
 try{
  const result=await db.batch(statements);
  if(!Array.isArray(result)||result.length!==statements.length||result.some(x=>!x.success||x.meta?.changes!==1))throw fail('OUTCOME_UNKNOWN');
 }catch(e){
  const saved=await groupReceipt(db,mutationKey,hash,rootId,request_id);if(saved)return saved;
  throw e.lifeosCode==='REVISION_CONFLICT'?e:fail('OUTCOME_UNKNOWN');
 }
 return {value:{records:changes.map(x=>x.after),mutation_request_id:request_id,replayed:false},target:rootId,committed:true};
}
