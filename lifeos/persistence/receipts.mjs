import { fail } from '../schema.mjs'
import { first } from './d1.mjs'

export async function receipt(db,mutationKey,hash){const r=await first(db,'SELECT request_id,intent_hash,after_json,record_id FROM lifeos_changes WHERE mutation_key=?',[mutationKey]);if(!r)return null;if(r.intent_hash!==hash)throw fail('IDEMPOTENCY_CONFLICT','mutation_key');return {value:{record:JSON.parse(r.after_json),mutation_request_id:r.request_id,replayed:true},target:r.record_id,replayed:true}}
