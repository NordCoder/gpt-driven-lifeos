import { fail, only, id, key, integer, recordTitle, object, bytes, MAX_PAGE_BYTES } from '../schema.mjs'
import { checkAutomationEvolution } from '../automation.mjs'
import { checkIntegrationEvolution } from '../integrations.mjs'
import { digest, now, own } from '../persistence/identity.mjs'
import { all, first, q } from '../persistence/d1.mjs'
import { getRecord, columns, toRecord } from '../persistence/records.mjs'
import { parentChainSql, parentChainGuard } from '../domain/task-parent.mjs'
import { nullableId, validateRecord } from '../domain/record-validation.mjs'

const treeSql="WITH RECURSIVE tree(id) AS (SELECT ? UNION SELECT child.id FROM lifeos_records child JOIN tree p ON json_extract(child.data_json,'$.parent_id')=p.id WHERE child.kind='Task') ";
const same=(a,b)=>(a??null)===(b??null);
const completed=data=>['done','completed'].includes(String(data?.status||'').toLowerCase());
const sectionFits=(section,task)=>section?.kind==='Section'&&(
 section.data.scope_type==='global'||
 section.data.scope_type==='project'&&section.data.scope_id===task.project_id||
 section.data.scope_type==='area'&&section.data.scope_id===task.area_id||
 section.data.scope_type==='subject'&&section.data.scope_id===task.data.subject_id
);

async function groupReceipt(db,mutationKey,hash,requestId){
 const old=await first(db,'SELECT request_id,intent_hash,changes_json FROM lifeos_change_groups WHERE mutation_key=?',[mutationKey]);
 if(!old)return null;
 if(old.intent_hash!==hash)throw fail('IDEMPOTENCY_CONFLICT','mutation_key');
 const records=JSON.parse(old.changes_json).map(change=>change.after);
 return {value:{records,mutation_request_id:old.request_id,replayed:old.request_id!==requestId},target:records[0].id,replayed:old.request_id!==requestId,committed:old.request_id===requestId};
}

// A hierarchy drag is an explicit, narrow variant of move_tree. An empty
// sibling_positions array means the moving task already fits in a rank gap.
const sameScope=(a,b)=>same(a.area_id,b.area_id)&&same(a.project_id,b.project_id)&&
 same(a.data.subject_id,b.data.subject_id)&&same(a.data.section_id,b.data.section_id)&&!b.data.section;
const movable=r=>r?.kind==='Task'&&!r.archived_at&&!completed(r.data)&&String(r.data.status).toLowerCase()!=='cancelled';

async function hierarchyPlan(db,args,moved,rows,section){
 const parentId=nullableId(args.data.parent_id,'parent_id');
 const position=integer(args.data.position,'position',0,1000000);
 if(!movable(moved)||moved.data.section)throw fail('INVALID_STATE','parent_id');
 if(moved.data.section_id&&(!sectionFits(section,moved)||section.archived_at))throw fail('INVALID_REFERENCE','section_id');
 if(!Array.isArray(args.sibling_positions))throw fail('INVALID_ARGUMENT','sibling_positions');
 if(rows.length+args.sibling_positions.length>50)throw fail('LIMIT_EXCEEDED');
 const parent=parentId?await getRecord(db,parentId):null;
 if(parentId&&(!movable(parent)||!sameScope(moved,parent)||!await first(db,parentChainSql,[parentId,moved.id])))
  throw fail('INVALID_REFERENCE','parent_id');
 const ids=new Set(rows.map(row=>row.id)),positions=new Set([position]),siblings=[];
 for(const item of args.sibling_positions){
  only(item,['id','expected_revision','position'],'sibling_positions');
  const siblingId=id(item.id),rank=integer(item.position,'position',0,1000000);
  if(ids.has(siblingId)||positions.has(rank))throw fail('INVALID_ARGUMENT','sibling_positions');
  ids.add(siblingId);positions.add(rank);
  const before=await getRecord(db,siblingId);
  if(!movable(before)||!sameScope(moved,before)||!same(before.data.parent_id,parentId))
   throw fail('INVALID_REFERENCE','sibling_positions');
  if(before.revision!==integer(item.expected_revision,'expected_revision'))throw fail('REVISION_CONFLICT');
  siblings.push({before,rank});
 }
 return {parent,siblings};
}

// Web-only, explicit operation. A normal update retains its existing semantics.
// Archived/done descendants move too, but their lifecycle and parent links do not change.
export async function moveTaskTree(db,args,requestId){
 only(args,['id','expected_revision','mutation_key','title','data','area_id','project_id','sibling_positions']);
 const hierarchy=own(args,'sibling_positions');
 if(hierarchy){
  only(args,['id','expected_revision','mutation_key','data','sibling_positions']);
  only(args.data,['parent_id','position','section_id','section'],'data');
  if(own(args.data,'section_id'))nullableId(args.data.section_id,'section_id');
 }
 const mutationKey=key(args.mutation_key),hash=await digest({op:'move_tree',args});
 const replay=await groupReceipt(db,mutationKey,hash,requestId);if(replay)return replay;
 if(await first(db,'SELECT request_id FROM lifeos_changes WHERE mutation_key=?',[mutationKey]))throw fail('IDEMPOTENCY_CONFLICT','mutation_key');
 const rootId=id(args.id),revision=integer(args.expected_revision,'expected_revision');
 const rows=(await all(db,treeSql+'SELECT '+columns+' FROM lifeos_records WHERE id IN (SELECT id FROM tree) ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,id LIMIT 51',[rootId,rootId])).map(toRecord);
 const root=rows[0];if(!root||root.id!==rootId)throw fail('NOT_FOUND');
 if(root.kind!=='Task'||root.archived_at||(!hierarchy&&root.data.parent_id))throw fail('INVALID_STATE','parent_id');
 if(root.revision!==revision)throw fail('REVISION_CONFLICT');
 if(rows.length>50)throw fail('LIMIT_EXCEEDED');
 const moved={...root,data:{...root.data,...(own(args,'data')?object(args.data,'data'):{})}};
 if(own(args,'title'))moved.title=recordTitle(moved.kind,args.title);
 if(own(args,'area_id'))moved.area_id=nullableId(args.area_id,'area_id');
 if(own(args,'project_id'))moved.project_id=nullableId(args.project_id,'project_id');
 if(!hierarchy&&!same(root.data.parent_id,moved.data.parent_id))throw fail('INVALID_ARGUMENT','parent_id');
 // Completion belongs to complete_tree, never to a scope edit.
 if(completed(root.data)!==completed(moved.data))throw fail('INVALID_STATE','status');
 const projectChanged=!same(root.project_id,moved.project_id),areaChanged=!same(root.area_id,moved.area_id),
 subjectChanged=!same(root.data.subject_id,moved.data.subject_id),
 sectionChanged=!same(root.data.section_id,moved.data.section_id)||!same(root.data.section,moved.data.section);
 if(!hierarchy&&!projectChanged&&!areaChanged&&!subjectChanged&&!sectionChanged)throw fail('INVALID_ARGUMENT','scope');
 const sectionCache=new Map();
 async function sectionFor(sectionId){
  if(!sectionId)return null;
  if(!sectionCache.has(sectionId))sectionCache.set(sectionId,await getRecord(db,sectionId));
  return sectionCache.get(sectionId);
 }
 // Capture the section revision before validation, and check it again inside the batch.
 const destinationSection=await sectionFor(moved.data.section_id);
 const {parent,siblings}=hierarchy?await hierarchyPlan(db,args,moved,rows,destinationSection):{parent:null,siblings:[]};
 checkAutomationEvolution('Task',root.data,moved.data,fail);
 checkIntegrationEvolution('Task',root.data,moved.data,fail);
 await validateRecord(db,moved,{previous:root});
 const timestamp=now(),changes=[];
 for(const before of rows){
  const after=before.id===rootId?moved:{...before,data:{...before.data}};
  if(before.id!==rootId){
   if(projectChanged)after.project_id=moved.project_id;
   if(areaChanged)after.area_id=moved.area_id;
   if(subjectChanged)after.data.subject_id=moved.data.subject_id??null;
   if(sectionChanged){
    const destination=await sectionFor(moved.data.section_id);
    const allowed=sectionFits(destination,after)&&(!destination.archived_at||same(before.data.section_id,destination.id));
    const nextSection=allowed?destination.id:null;
    if(!same(before.data.section_id,nextSection)||before.data.section){
     after.data.section_id=nextSection;after.data.section=null;
    }
   }else if(after.data.section_id){
    const section=await sectionFor(after.data.section_id);
    if(!sectionFits(section,after)){after.data.section_id=null;after.data.section=null;}
   }
  }
  if(before.id!==rootId&&same(before.project_id,after.project_id)&&same(before.area_id,after.area_id)&&JSON.stringify(before.data)===JSON.stringify(after.data))continue;
  after.revision=before.revision+1;after.updated_at=timestamp;
  if(before.id!==rootId)await validateRecord(db,after,{previous:before});
  changes.push({before,after});
 }
 for(const {before,rank} of siblings){
  const after={...before,data:{...before.data,position:rank},revision:before.revision+1,updated_at:timestamp};
  await validateRecord(db,after,{previous:before});
  changes.push({before,after});
 }
 const payload=JSON.stringify(changes);
 if(bytes(payload)>MAX_PAGE_BYTES)throw fail('LIMIT_EXCEEDED');
 const changed=new Map(changes.map(change=>[change.after.id,change.after.revision]));
 const expected=JSON.stringify(rows.map(row=>({id:row.id,revision:changed.get(row.id)??row.revision})));
 const snapshots=JSON.stringify([...sectionCache.values(),parent].filter(Boolean).map(row=>({id:row.id,revision:row.revision})));
 const statements=changes.map(({before,after})=>q(db,'UPDATE lifeos_records SET title=?,data_json=?,area_id=?,project_id=?,revision=?,updated_at=?,last_request_id=? WHERE id=? AND revision=?',[after.title,JSON.stringify(after.data),after.area_id,after.project_id,after.revision,timestamp,requestId,after.id,before.revision]));
 statements.push(q(db,'INSERT INTO lifeos_mutation_keys(mutation_key,request_id) VALUES(?,?)',[mutationKey,requestId]));
 // The NOT NULL receipt is the rollback gate. Verify the complete tree, even
 // unchanged members, and all section decisions against their read snapshots.
 const verified=treeSql+`INSERT INTO lifeos_change_groups(request_id,mutation_key,intent_hash,changes_json,created_at)
 SELECT ?,?,?,CASE WHEN
 (SELECT COUNT(*) FROM tree)=?
 AND NOT EXISTS (SELECT 1 FROM json_each(?) j LEFT JOIN lifeos_records r ON r.id=json_extract(j.value,'$.id')
  WHERE r.id IS NULL OR r.revision<>json_extract(j.value,'$.revision') OR r.id NOT IN (SELECT id FROM tree))
 AND NOT EXISTS (SELECT 1 FROM json_each(?) j LEFT JOIN lifeos_records r ON r.id=json_extract(j.value,'$.id')
  WHERE r.id IS NULL OR r.revision<>json_extract(j.value,'$.revision'))
 AND NOT EXISTS (SELECT 1 FROM json_each(?) j LEFT JOIN lifeos_records r ON r.id=j.value
  WHERE r.last_request_id IS NOT ?)
 ${parentChainGuard}
 AND NOT EXISTS (SELECT 1 FROM lifeos_changes WHERE mutation_key=?)
 THEN ? ELSE NULL END,?`;
 statements.push(q(db,verified,[rootId,requestId,mutationKey,hash,rows.length,expected,snapshots,JSON.stringify([...changed.keys()]),requestId,parent?.id??null,parent?.id??null,rootId,mutationKey,payload,timestamp]));
 statements.push(q(db,"UPDATE lifeos_requests SET finished_at=?,outcome='ok',target_id=?,result_count=?,target_ids_json=? WHERE id=? AND outcome='started'",[timestamp,rootId,changes.length,JSON.stringify(changes.map(change=>change.after.id)),requestId]));
 try{
  const result=await db.batch(statements);
  if(!Array.isArray(result)||result.length!==statements.length||result.some(item=>!item.success||item.meta?.changes!==1))throw fail('OUTCOME_UNKNOWN');
 }catch{
  const saved=await groupReceipt(db,mutationKey,hash,requestId);if(saved)return saved;
  if(await first(db,'SELECT request_id FROM lifeos_changes WHERE mutation_key=?',[mutationKey]))throw fail('IDEMPOTENCY_CONFLICT','mutation_key');
  throw fail('OUTCOME_UNKNOWN');
 }
 return {value:{records:changes.map(change=>change.after),mutation_request_id:requestId,replayed:false},target:rootId,committed:true};
}
