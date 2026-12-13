import { fail } from '../schema.mjs'
import { digest } from '../persistence/identity.mjs'
import { first, q } from '../persistence/d1.mjs'
import { columns, getRecord } from '../persistence/records.mjs'
import { parentChainSql, parentChainGuard } from '../domain/task-parent.mjs'
import { validateRecord } from '../domain/record-validation.mjs'
import { nextOccurrence, recurrenceSchedulePatch } from '../domain/recurrence.mjs'
import { legacyOccurrence } from '../domain/legacy-recurrence.mjs'

const terminal=r=>['done','completed','cancelled'].includes(String(r.data.status||'').toLowerCase())

// Called only for an open recurrent root. The successor is a sibling,
// never part of the tree being completed. No child is cloned.
export async function planSuccessor(db,root,timestamp,legacyZone){
 const structured=Boolean(root.data.recurrence)
 const occurrence=structured?nextOccurrence(root.data.recurrence,{currentAt:root.data.scheduled_at,completedAt:timestamp}):
  legacyOccurrence(root.data,{now:timestamp,zone:legacyZone})
 if(occurrence.status==='exhausted')return null
 if(occurrence.status!=='next')throw fail('INVALID_STATE','recurrence.'+occurrence.code)
 const {completed_at:_completed,...data}=root.data
 if(!structured){delete data.routine_id;delete data.routine_date}
 const patch=structured?recurrenceSchedulePatch(occurrence):occurrence.patch
 const after={...root,id:'los_'+(await digest([structured?'lifeos-recurrence-v1':'lifeos-legacy-recurrence-v1',root.id,root.revision])).slice(0,32),
  data:{...data,status:'todo',...patch},
  revision:1,created_at:timestamp,updated_at:timestamp,archived_at:null}
 let section=null,parent=null
 if(data.section_id){
  section=await getRecord(db,data.section_id)
  if(!section||section.archived_at){after.data.section_id=null;after.data.section=null;section=null}
 }
 if(data.parent_id){
  parent=await getRecord(db,data.parent_id)
  if(!parent||parent.kind!=='Task'||parent.archived_at||terminal(parent)||
    !await first(db,parentChainSql,[parent.id,after.id]))throw fail('INVALID_STATE','parent_id')
 }
 const encoded=await validateRecord(db,after)
 return {change:{before:null,after},encoded,section,parent}
}

// The INSERT is gated by the same scope/ancestry checks used to plan it.
// A zero-row insert causes the enclosing group receipt to fail and roll back.
export function insertSuccessor(db,plan,requestId){
 const {after}=plan.change,section=plan.section,parent=plan.parent
 const scopeGuard=" AND (? IS NULL OR EXISTS (SELECT 1 FROM lifeos_records WHERE id=? AND kind='Section' AND revision=? AND archived_at IS NULL))"
 const parentGuard=" AND (? IS NULL OR EXISTS (SELECT 1 FROM lifeos_records WHERE id=? AND kind='Task' AND revision=? AND archived_at IS NULL))"
 return q(db,'INSERT INTO lifeos_records('+columns+') SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE 1=1'+scopeGuard+parentGuard+parentChainGuard,
  [after.id,after.kind,after.title,plan.encoded,after.area_id,after.project_id,after.collection_id,after.revision,after.created_at,after.updated_at,after.archived_at,requestId,
   section?.id??null,section?.id??null,section?.revision??null,parent?.id??null,parent?.id??null,parent?.revision??null,parent?.id??null,parent?.id??null,after.id])
}
