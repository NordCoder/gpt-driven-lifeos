import { taskLists, listAreaArgs } from '../domain/task-lists.mjs'
import { automationIdentity, checkAutomationEvolution } from '../automation.mjs'
import { integrationIdentity, checkIntegrationEvolution } from '../integrations.mjs'
import { fail, object, only, recordTitle, integer, id, key, checkSchemaEvolution, canonical } from '../schema.mjs'
import { own, now, uuid, digest } from '../persistence/identity.mjs'
import { first, q } from '../persistence/d1.mjs'
import { columns, getRecord, requireRecord } from '../persistence/records.mjs'
import { bodyStatements } from '../persistence/note-bodies.mjs'
import { receipt } from '../persistence/receipts.mjs'
import { nullableId, requireKind, defaultStatus, validateRecord, validatePublication, planConflict } from '../domain/record-validation.mjs'
import { parentChainSql, parentChainGuard } from '../domain/task-parent.mjs'
import { projectParentSql, projectParentGuard } from '../domain/project-parent.mjs'
import { treeMutation, latestRootCompletion, hasCreatedOccurrence, historicalLegacySuccessor } from './task-tree.mjs'
import { moveTaskTree } from './move-task-tree.mjs'
import { cleanupSubjectNotes } from './subject-notes-cleanup.mjs'
import { noteFolderGuard } from '../domain/note-folders.mjs'
import { mutateNoteFolder } from './move-note-folder.mjs'

const doneTask=r=>['done','completed'].includes(String(r.data.status||'').toLowerCase())
function guardRecurrenceStatus(previous,next){
 if(next.kind!=='Task')return
 if(!previous){if(next.data.recurrence&&doneTask(next))throw fail('INVALID_STATE','recurrence.status');return}
 if((previous.data.recurrence||next.data.recurrence)&&doneTask(previous)!==doneTask(next))throw fail('INVALID_STATE','recurrence.use_complete_tree');
 if(doneTask(previous)&&(previous.data.recurrence||next.data.recurrence)&&canonical(previous.data.recurrence??null)!==canonical(next.data.recurrence??null))throw fail('INVALID_STATE','recurrence.completed');
}

async function guardLegacyStatus(db,previous,next){
 if(previous.kind!=='Task'||!(previous.data.repeat||next.data.repeat))return
 if(!doneTask(previous)&&doneTask(next))throw fail('INVALID_STATE','recurrence.use_complete_tree')
 if(doneTask(previous)&&(!doneTask(next)||previous.data.repeat!==next.data.repeat)){
  const prior=await latestRootCompletion(db,previous.id)
  if(hasCreatedOccurrence(prior))throw fail('INVALID_STATE','recurrence.use_restore_tree')
  if(await historicalLegacySuccessor(db,previous,prior))throw fail('INVALID_STATE','recurrence.historical_successor')
 }
}

export async function mutate(db,op,args,request_id,access,noteWrite){
 function writeGuard(record,previous){
  const guard=noteFolderGuard(record,previous);
  if(access){
   const privacy=access.guard(record,previous);
   guard.sql+=privacy.sql;guard.bind.push(...privacy.bind);
  }
  if(noteWrite?.editId){
    guard.sql+=' AND EXISTS(SELECT 1 FROM lifeos_note_edits WHERE edit_id=? AND note_id=? AND base_revision=? AND received=total_bytes AND expires_at>unixepoch())';
    guard.bind.push(noteWrite.editId,record.id,previous.revision);
  }
  return guard;
 }
 if(op==='complete_tree'||op==='restore_tree')return treeMutation(db,op,args,request_id)
 if(op==='move_tree')return moveTaskTree(db,args,request_id)
 if(op==='move_note_folder'||op==='archive_note_folder')return mutateNoteFolder(db,op,args,request_id,access)
 if(op==='subject_notes_cleanup')return cleanupSubjectNotes(db,args,request_id)
 object(args);const mutationKey=key(args.mutation_key),hash=noteWrite?.hash??await digest({op,args});let replay=await receipt(db,mutationKey,hash);if(replay)return replay;if(await first(db,'SELECT request_id FROM lifeos_mutation_keys WHERE mutation_key=?',[mutationKey]))throw fail('IDEMPOTENCY_CONFLICT','mutation_key')
 let prev=null,r,encoded,statement,identity=null;
 // A new task membership must still target an active section when the write commits.
 // Existing memberships may survive section archive and become visible again on restore.
 const sectionGuard=" AND (? IS NULL OR EXISTS (SELECT 1 FROM lifeos_records s WHERE s.id=? AND s.kind='Section' AND s.archived_at IS NULL))";
 let newSection=null,newParent=null,newProjectParent=null;
 if(op==='create'){
  // A stale pre-atomic client must reload rather than create a separate
  // occurrence. Existing committed receipts were checked above, so replay
  // of a historical request is still supported.
  if(/^repeat_los_[0-9a-f]{32}_[1-9]\d*$/u.test(mutationKey))throw fail('INVALID_STATE','recurrence.client_upgrade')
  only(args,['mutation_key','kind','title','data','area_id','project_id','collection_id']);const kind=requireKind(args.kind),t=now(),data=own(args,'data')?object(args.data,'data'):{};
  if(kind==='JournalEntry'&&!own(data,'body'))throw fail('INVALID_ARGUMENT','body');
  const list = kind === 'Area' && taskLists.find(item => listAreaArgs(item).mutation_key === mutationKey);
  if(list && hash !== await digest({op,args:listAreaArgs(list)}))throw fail('INVALID_ARGUMENT','mutation_key');
  r={id:list ? list.id : uuid('los_'),kind,title:recordTitle(kind,args.title),data:{...(defaultStatus[kind]?{status:defaultStatus[kind]}:{}),...data},area_id:own(args,'area_id')?nullableId(args.area_id,'area_id'):null,project_id:own(args,'project_id')?nullableId(args.project_id,'project_id'):null,collection_id:own(args,'collection_id')?nullableId(args.collection_id,'collection_id'):null,revision:1,created_at:t,updated_at:t,archived_at:null};
  guardRecurrenceStatus(null,r);if(r.kind==='AutomationRun'&&(r.data.status!=='running'||r.data.finished_at!=null))throw fail('INVALID_STATE','status');encoded=await validateRecord(db,r);if(r.kind==='Task'&&r.data.routine_date){const routine=await requireRecord(db,r.data.routine_id,'Routine','routine_id');if(routine.archived_at||routine.data.status!=='active')throw fail('INVALID_STATE','routine_id')}identity=integrationIdentity(r.kind,r.data)??automationIdentity(r.kind,r.data);if(identity){r.id='los_'+(await digest(['lifeos-integration-v1',identity])).slice(0,32);if(await getRecord(db,r.id)){replay=await receipt(db,mutationKey,hash);if(replay)return replay;const original=await first(db,'SELECT mutation_key FROM lifeos_changes WHERE record_id=? AND revision=1',[r.id]);if(!original||original.mutation_key===mutationKey)throw fail('OUTCOME_UNKNOWN');throw fail('IDENTITY_CONFLICT')}encoded=await validateRecord(db,r)}if(r.kind==='IntegrationOperation'&&r.data.status!=='planned')throw fail('INVALID_STATE','status');if(r.kind==='IntegrationState'&&(r.data.checkpoint!=null||r.data.last_success_at!=null)&&r.data.status!=='healthy')throw fail('INVALID_STATE','checkpoint');await validatePublication(db,r);if(await planConflict(db,r))throw fail('PLAN_CONFLICT');
  newSection=r.kind==='Task'?r.data.section_id??null:null;
  newParent=r.kind==='Task'?r.data.parent_id??null:null;
  if(newParent&&!(await first(db,parentChainSql,[newParent,r.id])))throw fail('INVALID_REFERENCE','parent_id');
  newProjectParent=r.kind==='Project'?r.project_id:null;
  if(newProjectParent&&!(await first(db,projectParentSql,[newProjectParent,r.id,newProjectParent])))throw fail('INVALID_REFERENCE','project_id');
  const folderGuard=writeGuard(r,null);statement=q(db,`INSERT INTO lifeos_records(${columns}) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (? IS NULL OR EXISTS (SELECT 1 FROM lifeos_records WHERE id=? AND kind='Collection' AND archived_at IS NULL))`+sectionGuard+parentChainGuard+projectParentGuard+folderGuard.sql,[r.id,r.kind,r.title,encoded,r.area_id,r.project_id,r.collection_id,r.revision,r.created_at,r.updated_at,r.archived_at,request_id,r.collection_id,r.collection_id,newSection,newSection,newParent,newParent,r.id,newProjectParent,newProjectParent,r.id,newProjectParent,...folderGuard.bind]);
 }else{
  only(args,op==='update'?['mutation_key','id','expected_revision','title','data','area_id','project_id']:['mutation_key','id','expected_revision']);const recordId=id(args.id),rev=integer(args.expected_revision,'expected_revision');prev=await getRecord(db,recordId);if(!prev||access&&!await access.allowed(prev))throw fail('NOT_FOUND');if(prev.revision!==rev)throw fail('REVISION_CONFLICT');if(op==='restore'?!prev.archived_at:!!prev.archived_at)throw fail('INVALID_STATE');
  r={...prev,revision:prev.revision+1,updated_at:now()};
  if(op==='update'){
   if(!['title','data','area_id','project_id'].some(k=>own(args,k)))throw fail('INVALID_ARGUMENT');
   if(own(args,'title'))r.title=recordTitle(r.kind,args.title);if(own(args,'data'))r.data={...prev.data,...object(args.data,'data')};if(own(args,'area_id'))r.area_id=nullableId(args.area_id,'area_id');if(own(args,'project_id'))r.project_id=nullableId(args.project_id,'project_id');
  }else if(op==='archive')r.archived_at=r.updated_at;else r.archived_at=null;
  if(op==='update'){guardRecurrenceStatus(prev,r);await guardLegacyStatus(db,prev,r)}if(r.kind==='AutomationRun'){if(op==='archive'&&prev.data.status==='running')throw fail('INVALID_STATE','status');if(op==='update'){checkAutomationEvolution(r.kind,prev.data,r.data,fail);if(own(args.data??{},'finished_at'))throw fail('INVALID_ARGUMENT','finished_at');if(r.data.status!=='running')r.data.finished_at=r.updated_at}}if(op==='update'&&r.kind==='Task')checkAutomationEvolution(r.kind,prev.data,r.data,fail);encoded=await validateRecord(db,r,{checkCollection:op!=='archive',previous:prev});if(r.kind==='Collection')checkSchemaEvolution(prev.data.fields,r.data.fields);checkIntegrationEvolution(r.kind,prev.data,r.data,fail);if(r.kind==='IntegrationOperation'&&prev.data.status==='planned'&&r.data.status==='unknown')await validatePublication(db,r);if(op==='archive'&&r.kind==='IntegrationOperation'&&['planned','unknown'].includes(r.data.status))throw fail('INVALID_STATE','status');if(await planConflict(db,r))throw fail('PLAN_CONFLICT');
  newSection=r.kind==='Task'&&r.data.section_id!==prev.data.section_id?r.data.section_id??null:null;
  newParent=r.kind==='Task'&&r.data.parent_id!==prev.data.parent_id?r.data.parent_id??null:null;
  if(newParent&&!(await first(db,parentChainSql,[newParent,r.id])))throw fail('INVALID_REFERENCE','parent_id');
  newProjectParent=r.kind==='Project'&&r.project_id!==prev.project_id?r.project_id:null;
  if(newProjectParent&&!(await first(db,projectParentSql,[newProjectParent,r.id,newProjectParent])))throw fail('INVALID_REFERENCE','project_id');
  const folderGuard=writeGuard(r,prev);statement=q(db,`UPDATE lifeos_records SET title=?,data_json=?,area_id=?,project_id=?,revision=?,updated_at=?,archived_at=?,last_request_id=? WHERE id=? AND revision=? AND (?=1 OR collection_id IS NULL OR EXISTS(SELECT 1 FROM lifeos_records c WHERE c.id=lifeos_records.collection_id AND c.kind='Collection' AND c.archived_at IS NULL))`+sectionGuard+parentChainGuard+projectParentGuard+folderGuard.sql,[r.title,encoded,r.area_id,r.project_id,r.revision,r.updated_at,r.archived_at,request_id,r.id,rev,op==='archive'?1:0,newSection,newSection,newParent,newParent,r.id,newProjectParent,newProjectParent,r.id,newProjectParent,...folderGuard.bind]);
 }
 // The version, receipt and audit are conditional on the same successful CAS.
 const versions=await bodyStatements(db,r,prev,request_id,noteWrite,Boolean(access));
 // Exact before/after snapshots enable a field diff; credentials and request bodies are not logged.
 const after=JSON.stringify(r),before=prev?JSON.stringify(prev):null;
 const change=q(db,`INSERT INTO lifeos_changes(request_id,mutation_key,intent_hash,record_id,revision,before_json,after_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM lifeos_records WHERE id=? AND last_request_id=?)`,[request_id,mutationKey,hash,r.id,r.revision,before,after,r.updated_at,r.id,request_id]);
 const reserve=q(db,'INSERT INTO lifeos_mutation_keys(mutation_key,request_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM lifeos_records WHERE id=? AND last_request_id=?)',[mutationKey,request_id,r.id,request_id]);
 const finish=q(db,`UPDATE lifeos_requests SET finished_at=?,outcome='ok',target_id=?,result_count=1,target_ids_json=json_array(?) WHERE id=? AND outcome='started' AND EXISTS(SELECT 1 FROM lifeos_changes WHERE request_id=?)`,[now(),r.id,r.id,request_id,request_id]);
 try{
  const res=await db.batch([statement,reserve,change,...versions,finish]);if(!Array.isArray(res)||res.length!==4+versions.length||res.some(x=>!x.success))throw fail('DATABASE_UNAVAILABLE');
  if(res[0].meta?.changes===0){if(newProjectParent&&!(await first(db,projectParentSql,[newProjectParent,r.id,newProjectParent])))throw fail('INVALID_REFERENCE','project_id');if(r.collection_id&&op!=='archive'&&(await getRecord(db,r.collection_id))?.archived_at)throw fail('COLLECTION_ARCHIVED');throw fail('REVISION_CONFLICT')}
  if(res.some(x=>x.meta?.changes!==1))throw fail('OUTCOME_UNKNOWN');
 }catch(e){
  // A concurrent retry or ambiguous network outcome may already have committed.
  // Receipt verification is safe. Never automatically repeat a mutation.
  try{replay=await receipt(db,mutationKey,hash);if(replay){if(replay.value.mutation_request_id===request_id)return {...replay,value:{...replay.value,replayed:false},replayed:false,committed:true};return replay}}catch(err){if(err.lifeosCode==='IDEMPOTENCY_CONFLICT')throw err;throw fail('OUTCOME_UNKNOWN')}
  if(['REVISION_CONFLICT','COLLECTION_ARCHIVED','INVALID_REFERENCE'].includes(e.lifeosCode))throw e;
  try{if(identity&&await getRecord(db,r.id)){const original=await first(db,'SELECT mutation_key FROM lifeos_changes WHERE record_id=? AND revision=1',[r.id]);if(original&&original.mutation_key!==mutationKey)throw fail('IDENTITY_CONFLICT');}if(await planConflict(db,r))throw fail('PLAN_CONFLICT')}catch(err){if(['PLAN_CONFLICT','IDENTITY_CONFLICT'].includes(err.lifeosCode))throw err}
  throw fail('OUTCOME_UNKNOWN');
 }
 return {value:{record:r,mutation_request_id:request_id,replayed:false},target:r.id,committed:true}
}
