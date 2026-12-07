import { fail } from '../schema.mjs'

export const q=(db,sql,args=[])=>db.prepare(sql).bind(...args)
export async function all(db,sql,args=[]){const r=await q(db,sql,args).all();if(!r?.success||!Array.isArray(r.results))throw fail('DATABASE_UNAVAILABLE');return r.results}
export async function run(db,sql,args=[]){const r=await q(db,sql,args).run();if(!r?.success||!Number.isInteger(r.meta?.changes))throw fail('DATABASE_UNAVAILABLE');return r.meta.changes}
export async function first(db,sql,args=[]){return q(db,sql,args).first()}
export function binding(env){const db=env.TELEGRAM_COORDINATOR;if(!db?.prepare||!db?.batch)throw fail('DATABASE_UNAVAILABLE');return db}
