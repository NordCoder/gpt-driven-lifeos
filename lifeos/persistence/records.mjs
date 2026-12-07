import { fail } from '../schema.mjs'
import { first } from './d1.mjs'

export const columns='id,kind,title,data_json,area_id,project_id,collection_id,revision,created_at,updated_at,archived_at,last_request_id'
export const toRecord=r=>r?{id:r.id,kind:r.kind,title:r.title,data:JSON.parse(r.data_json),area_id:r.area_id,project_id:r.project_id,collection_id:r.collection_id,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at}:null
export async function getRecord(db,record_id){return toRecord(await first(db,`SELECT ${columns} FROM lifeos_records WHERE id=?`,[record_id]))}
export async function requireRecord(db,record_id,kind,field){const r=await getRecord(db,record_id);if(!r||kind&&r.kind!==kind)throw fail('INVALID_REFERENCE',field);return r}
