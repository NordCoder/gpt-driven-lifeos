import { canonical } from '../schema.mjs'

export const own=(x,k)=>Object.hasOwn(x,k)
export const now=()=>new Date().toISOString()
export const uuid=prefix=>prefix+crypto.randomUUID().replaceAll('-','')
export const requestId=()=>uuid('req_')
export async function digest(input){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(input)))),b=>b.toString(16).padStart(2,'0')).join('')}
