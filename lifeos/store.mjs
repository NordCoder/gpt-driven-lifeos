import { CORE_VERSION, only, id, fail, schemaInfo } from './schema.mjs'
import { first } from './persistence/d1.mjs'
import { getRecord } from './persistence/records.mjs'
import {noteOps,noteOperation,openNoteWindow} from './application/note-operations.mjs'
import {projectNote} from './persistence/note-bodies.mjs'
import { mutate } from './application/record-mutations.mjs'
import { listRecords } from './application/record-queries.mjs'
import { previewWorkspace } from './application/workspace-preview.mjs'
import { audit, history, activity } from './application/audit-queries.mjs'

// Stable service boundary; implementation lives in domain, application and persistence.
export { binding } from './persistence/d1.mjs'
export { requestId } from './persistence/identity.mjs'
export { beginRequest, finishRequest } from './persistence/request-audit.mjs'

export const OPERATIONS=[...noteOps,'note_replace','note_import','status','schema','get','list','create','update','archive','restore','complete_tree','restore_tree','move_tree','move_note_folder','archive_note_folder','audit','history','activity','subject_notes_cleanup']
const mutations=new Set(['create','update','archive','restore','complete_tree','restore_tree','move_tree','move_note_folder','archive_note_folder','subject_notes_cleanup'])

export async function perform(db,op,args,request_id,access){if(noteOps.includes(op))return noteOperation(db,op,args,request_id,access);
 if(mutations.has(op)||op==='note_replace'||op==='note_import'){
  const explicit=op==='note_replace'||op==='note_import';
  if(explicit&&(!access||typeof args?.data?.body!=='string'))throw fail('INVALID_ARGUMENT','body');
  const action=explicit?(op==='note_import'?'create':'update'):op;
  const result=await mutate(db,action,args,request_id,access,explicit?{}:undefined);
  if(result.value.record?.kind==='JournalEntry'){
   const r=result.value.record;
   if(result.replayed&&access&&(!await access.allowed(r)||!await access.allowed(await getRecord(db,r.id))))throw fail('NOT_FOUND');
   try{result.value.record=await projectNote(db,r,access&&!explicit?'inline':'compact')}
   catch{throw fail('OUTCOME_UNKNOWN')}
  }
  if(result.value.records && (action==='move_note_folder'||action==='archive_note_folder')){
    for(const r of result.value.records)if(r.kind==='JournalEntry')r.body_omitted=true;
  }
  return result;
 }
 let value,target=null;switch(op){
 case 'status':only(args,[]);await first(db,'SELECT id FROM lifeos_records LIMIT 1');await first(db,'SELECT request_id FROM lifeos_changes LIMIT 1');value={version:CORE_VERSION,build_id:'lifeos-core-0.6.0-stage06',schema_version:1,ready:true,operations:OPERATIONS};break;
 case 'schema':only(args,['preview']);value=Object.hasOwn(args,'preview')?{preview:await previewWorkspace(db,args.preview,access)}:schemaInfo();break;
 case 'get': {
  const windowed=access&&args?.note_window===true;
  only(args,windowed?['id','note_window']:['id']);
  target=id(args.id);
  const record=await getRecord(db,target);
  if(!record||access&&!await access.allowed(record))throw fail('NOT_FOUND');
  value=windowed?await openNoteWindow(db,record,access):{record:await projectNote(db,record,access?'full':'mcp')};
  break;
 }
 case 'list':value=await listRecords(db,args,access);
  if(access&&args.kind==='NoteFolder'&&args.note_scope&&!args.cursor){
   const locks=await access.locks(args);
   if(locks.length)value.folder_locks=locks;
  }
  break;
 case 'audit':value=await audit(db,args);break;
 case 'history':target=id(args.id);value=await history(db,args,access);break;
 case 'activity':value=await activity(db,args,access);break;
 default:throw fail('UNSUPPORTED_OPERATION')}
 return {value,target,resultCount:Array.isArray(value.items)?value.items.length:(target?1:null),targets:op==='list'?value.items.map(x=>x.id):(target?[target]:null)}
}
