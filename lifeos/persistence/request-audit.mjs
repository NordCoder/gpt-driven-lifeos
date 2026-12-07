import { fail } from '../schema.mjs'
import { run } from './d1.mjs'
import { now } from './identity.mjs'

export async function beginRequest(db,request_id,channel,operation){if(await run(db,'INSERT INTO lifeos_requests(id,channel,operation,started_at,outcome) VALUES(?,?,?,?,?)',[request_id,channel,operation,now(),'started'])!==1)throw fail('AUDIT_UNAVAILABLE')}
export async function finishRequest(db,request_id,outcome,target=null,error=null,resultCount=null,targets=null){if(await run(db,'UPDATE lifeos_requests SET finished_at=?,outcome=?,target_id=?,error_code=?,result_count=?,target_ids_json=? WHERE id=? AND outcome=\'started\'',[now(),outcome,target,error,resultCount,targets===null?null:JSON.stringify(targets),request_id])!==1)throw fail('AUDIT_UNAVAILABLE')}
