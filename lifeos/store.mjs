import { CORE_VERSION, only, id, fail, schemaInfo } from './schema.mjs'
import { first } from './persistence/d1.mjs'
import { getRecord } from './persistence/records.mjs'
import { mutate } from './application/record-mutations.mjs'
import { listRecords } from './application/record-queries.mjs'
import { previewWorkspace } from './application/workspace-preview.mjs'
import { audit, history, activity } from './application/audit-queries.mjs'

// Stable service boundary; implementation lives in domain, application and persistence.
export { binding } from './persistence/d1.mjs'
export { requestId } from './persistence/identity.mjs'
export { beginRequest, finishRequest } from './persistence/request-audit.mjs'

export const OPERATIONS=['status','schema','get','list','create','update','archive','restore','complete_tree','restore_tree','move_tree','move_note_folder','archive_note_folder','audit','history','activity','subject_notes_cleanup']
const mutations=new Set(['create','update','archive','restore','complete_tree','restore_tree','move_tree','move_note_folder','archive_note_folder','subject_notes_cleanup'])

export async function perform(db,op,args,request_id,access){if(mutations.has(op))return mutate(db,op,args,request_id,access);let value,target=null;switch(op){
 case 'status':only(args,[]);await first(db,'SELECT id FROM lifeos_records LIMIT 1');await first(db,'SELECT request_id FROM lifeos_changes LIMIT 1');value={version:CORE_VERSION,build_id:'lifeos-core-0.6.0-stage06',schema_version:1,ready:true,operations:OPERATIONS};break;
 case 'schema':only(args,['preview']);value=Object.hasOwn(args,'preview')?{preview:await previewWorkspace(db,args.preview,access)}:schemaInfo();break;
 case 'get':only(args,['id']);target=id(args.id);value={record:await getRecord(db,target)};if(!value.record||access&&!await access.allowed(value.record))throw fail('NOT_FOUND');break;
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
