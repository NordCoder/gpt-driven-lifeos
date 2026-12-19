import {bankHistory} from './application/bank-history.mjs'
import {folderAccess,changeFolderLock} from './application/folder-locks.mjs'
import {reminderOperations,reminderOperation} from './application/reminders.mjs'
import {authorize} from '../service/authorize.mjs'
import {fileOperations,files} from './application/attachments.mjs'
import {MAX_NOTE_BODY_BYTES} from './domain/note-limits.mjs'
import {fail} from './schema.mjs'
import {binding,requestId,beginRequest,finishRequest,perform,OPERATIONS} from './store.mjs'
const known=new Set(['STALE_CURSOR','INVALID_OFFSET','NOTE_TOO_LARGE','CHUNK_TOO_LARGE','HASH_MISMATCH','PROVIDER_UNAVAILABLE','NOT_CONFIGURED','AUTH_REQUIRED','ACCESS_DENIED','INVALID_ARGUMENT','INVALID_REFERENCE','INVALID_STATE','NOT_FOUND','REVISION_CONFLICT','IDEMPOTENCY_CONFLICT','IDENTITY_CONFLICT','SCHEMA_CONFLICT','COLLECTION_ARCHIVED','PLAN_CONFLICT','LIMIT_EXCEEDED','DATABASE_UNAVAILABLE','AUDIT_UNAVAILABLE','OUTCOME_UNKNOWN','UNSUPPORTED_OPERATION'])
function errorInfo(e){const code=e?.lifeosCode??(e?.code==='AUTH_REQUIRED'||e?.code==='NOT_CONFIGURED'?e.code:'DATABASE_UNAVAILABLE');return {...(code==='NOTE_TOO_LARGE'&&{limit_bytes:MAX_NOTE_BODY_BYTES,total_bytes:e.size}),code:known.has(code)?code:'DATABASE_UNAVAILABLE',...(typeof e?.field==='string'&&{field:e.field.slice(0,100)})}}
// Both future MCP and browser entry use this boundary; channel is set by the trusted transport.
export async function executeLifeOS({request,env,channel,operation,loadArgs}){
 const lock=operation==='folder_lock';
 const history=operation==='bank_history';
 const request_id=requestId();let db,started=false,committed=false,attemptedMutation=false,targetHint=null;
 try{
  authorize(request,env);if(env.LIFEOS_ENABLED!=='1')throw fail('NOT_CONFIGURED');if(!['web','mcp'].includes(channel))throw fail('ACCESS_DENIED');if(channel==='mcp'&&env.LIFEOS_MCP_ENABLED!=='1')throw fail('NOT_CONFIGURED');db=binding(env);
  try{await beginRequest(db,request_id,channel,(history||lock||OPERATIONS.includes(operation)||fileOperations.includes(operation)||reminderOperations.includes(operation))?operation:'unknown');started=true}catch{throw fail('AUDIT_UNAVAILABLE')}
  const fileOperation=fileOperations.includes(operation);
  const reminder=reminderOperations.includes(operation);
  if((history||lock||fileOperation||reminder)&&channel!=='web')throw fail('UNSUPPORTED_OPERATION');
  if(channel==='mcp'&&['note_replace','note_import','activity','complete_tree','restore_tree','move_tree','move_note_folder','archive_note_folder','subject_notes_cleanup'].includes(operation))throw fail('UNSUPPORTED_OPERATION');
  const args=await loadArgs();if(typeof args?.id==='string'&&/^los_[0-9a-f]{32}$/.test(args.id))targetHint=args.id;if(typeof args?.collection_id==='string'&&/^los_[0-9a-f]{32}$/.test(args.collection_id))targetHint=args.collection_id;attemptedMutation=['note_replace','note_import','note_append','note_edit_begin','note_edit_chunk','note_edit_commit','note_edit_abort','create','update','archive','restore','complete_tree','restore_tree','move_tree','move_note_folder','archive_note_folder'].includes(operation)||(operation==='subject_notes_cleanup'&&(args.mode??'dry_run')==='apply');
  if(fileOperation)attemptedMutation=['attachment_upload','attachment_remove'].includes(operation);
  if(reminder)attemptedMutation=operation!=='reminder_status';
  const access=channel==='web'&&!reminder&&!history ? await folderAccess(db,request) : null;
  if(lock)attemptedMutation=true;
  const result=history?await bankHistory(env,args):lock?await changeFolderLock(db,access,args):reminder?await reminderOperation(db,env,operation,args):fileOperation?await files(db,env.LIFEOS_ATTACHMENTS,operation,args,request.body,request_id,access):await perform(db,operation,args,request_id,access);
  if(access&&result.replayed){
   const records=result.value.records??[result.value.record];
   if(records.some(r=>['JournalEntry','NoteFolder'].includes(r?.kind))){
    const visible=await access.visibility(true);
    if(!records.every(visible))throw fail('NOT_FOUND');
   }
  }
  if(channel==='web'&&operation==='schema'&&env.LIFEOS_ZENMONEY_TOKEN&&!args.preview)result.value.bank_history=true;
  if(channel==='web'&&operation==='schema'&&env.LIFEOS_ATTACHMENTS&&!args.preview)result.value.attachments=true;
  committed=!!result.committed;
  if(!committed){try{await finishRequest(db,request_id,result.replayed?'replayed':'ok',result.target??null,null,result.replayed?1:result.resultCount??null,result.replayed?[result.target]:result.targets??null)}catch{throw fail((history||lock||fileOperation||reminder)&&attemptedMutation?'OUTCOME_UNKNOWN':'AUDIT_UNAVAILABLE')}}
  return {status:'ok',request_id,...result.value};
 }catch(e){
  let error=errorInfo(e);
  // If a write outcome is unknown, the original audit row remains started for reconciliation.
  // Never label a potentially committed mutation as failed or repeat it automatically.
  if(started&&!committed&&error.code!=='OUTCOME_UNKNOWN'){
   try{await finishRequest(db,request_id,'error',targetHint,error.code)}catch{error={code:attemptedMutation?'OUTCOME_UNKNOWN':'AUDIT_UNAVAILABLE'}}
  }
  return {status:'error',request_id,error};
 }
}
