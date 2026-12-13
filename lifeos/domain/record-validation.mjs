import { KINDS, fail, id, validateData } from '../schema.mjs'
import { INTEGRATION_DEFAULTS } from '../integrations.mjs'
import { requireRecord, getRecord } from '../persistence/records.mjs'
import { first } from '../persistence/d1.mjs'
import { validateNoteFolder } from './note-folders.mjs'

export const nullableId=(x,k)=>x===null?null:id(x,k)
export const requireKind=x=>{if(!KINDS.includes(x))throw fail('INVALID_ARGUMENT','kind');return x}

export const defaultStatus={Area:'active',Goal:'active',Project:'active',Task:'todo',Routine:'active',DailyPlan:'draft',WeeklyPlan:'draft',Capture:'new',Decision:'proposed',...INTEGRATION_DEFAULTS,AutomationRun:'running'}
export async function validateRecord(db,r,{checkCollection=true,previous=null}={}){if(r.area_id){if(r.area_id===r.id)throw fail('INVALID_REFERENCE','area_id');await requireRecord(db,r.area_id,'Area','area_id')}if(r.project_id){if(r.project_id===r.id)throw fail('INVALID_REFERENCE','project_id');await requireRecord(db,r.project_id,'Project','project_id')}
 let fields=[];if(r.kind==='CollectionRecord'){if(!r.collection_id)throw fail('INVALID_ARGUMENT','collection_id');const c=await requireRecord(db,r.collection_id,'Collection','collection_id');if(checkCollection&&c.archived_at)throw fail('COLLECTION_ARCHIVED','collection_id');fields=c.data.fields}else if(r.collection_id!==null)throw fail('INVALID_ARGUMENT','collection_id')
 const historicalSection=r.kind==='Task'&&previous?.data?.section_id===r.data.section_id&&previous?.project_id===r.project_id&&previous?.area_id===r.area_id&&(previous?.data?.subject_id??null)===(r.data.subject_id??null);
 const {encoded,refs}=validateData(r.kind,r.data,fields);if(r.kind==='NoteFolder')await validateNoteFolder(db,r,previous);const checked=new Set();for(const ref of refs){
  // Keep imported broken links editable until explicitly repaired, but never
  // accept a new dangling or cyclic relationship.
  if(r.kind==='Task'&&ref.field==='parent_id'&&previous?.data?.parent_id===ref.id)continue;
  if(ref.field==='section_id'&&historicalSection)continue;
  if(ref.id===r.id)throw fail('INVALID_REFERENCE',ref.field);const k=ref.kind+':'+ref.id;if(!checked.has(k)){await requireRecord(db,ref.id,ref.kind,ref.field);checked.add(k)}
 }if(r.kind==='Section'){const type=r.data.scope_type,scopeId=r.data.scope_id;if(type==='global'&&scopeId!=null||type!=='global'&&scopeId==null)throw fail('INVALID_ARGUMENT','scope_id');if(scopeId){const expected={project:'Project',area:'Area',subject:'CollectionRecord'}[type];const scope=await requireRecord(db,id(scopeId,'scope_id'),expected,'scope_id');if(scope.archived_at)throw fail('INVALID_STATE','scope_id')}}if(r.kind==='Task'&&r.data.section_id){const s=await getRecord(db,r.data.section_id);if(!s||s.kind!=='Section'){if(historicalSection)return encoded;throw fail('INVALID_REFERENCE','section_id')}if(s.archived_at&&previous?.data?.section_id!==s.id)throw fail('INVALID_STATE','section_id');const scope=s.data.scope_type,scopeId=s.data.scope_id;const matches=scope==='global'||scope==='area'&&scopeId===r.area_id||scope==='project'&&scopeId===r.project_id||scope==='subject'&&scopeId===r.data.subject_id;if(!matches&&!historicalSection)throw fail('INVALID_REFERENCE','section_id')}return encoded}
export async function validatePublication(db,r){if(r.kind!=='IntegrationOperation'||r.data.provider!=='todoist'||r.data.action!=='create')return;const p=await requireRecord(db,r.data.plan_id,'DailyPlan','plan_id'),t=await requireRecord(db,r.data.target_id,'Task','target_id');if(p.archived_at||p.data.status!=='approved'||!p.data.task_ids?.includes(t.id)||t.archived_at||['done','cancelled'].includes(t.data.status))throw fail('INVALID_STATE','plan_id')}
export async function planConflict(db,r){if(!['DailyPlan','WeeklyPlan'].includes(r.kind)||r.archived_at)return false;const fld=r.kind==='DailyPlan'?'date':'week_start';return !!await first(db,`SELECT id FROM lifeos_records WHERE kind=? AND archived_at IS NULL AND json_extract(data_json,?)=? AND id<>?`,[r.kind,'$.'+fld,r.data[fld],r.id])}
