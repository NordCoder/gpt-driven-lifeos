import {failure} from '../service/errors.mjs'
export const CATEGORIES=Object.freeze(['private','bot','group','supergroup','channel','saved','archived'])
const decisions=new Set(['inherit','allow','deny'])
export const MAX_RULES=5000
export const policyHeaders={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
const invalid=()=>{throw failure('INVALID_ARGUMENT')}
const unsafe=()=>{throw failure('UNSAFE_SESSION_STATE')}
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))
export function validChatId(id){
 if(typeof id!=='string'||!/^(channel|group|user|saved):[1-9][0-9]{0,15}$/.test(id))return false
 return Number.isSafeInteger(Number(id.split(':')[1]))
}
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined
function db(env){if(!env.TELEGRAM_COORDINATOR?.prepare)throw failure('NOT_CONFIGURED');return env.TELEGRAM_COORDINATOR}
function validMap(x,keys){return plain(x)&&Object.entries(x).every(([k,v])=>keys(k)&&['allow','deny'].includes(v))}
function validateDocument(x){
 if(!plain(x)||!['allowlist','denylist'].includes(x.mode)||typeof x.enabled!=='boolean'||
 !(x.account_id===null||(typeof x.account_id==='string'&&validChatId('user:'+x.account_id)))||(x.enabled&&x.account_id===null)||
 !validMap(x.categories,k=>CATEGORIES.includes(k))||!validMap(x.permissions,validChatId)||Object.keys(x.permissions).length>MAX_RULES)unsafe()
}
export async function readPolicy(env){
 // D1 without the Sessions API executes on the primary; one SELECT = one snapshot.
 const row=await db(env).prepare('SELECT revision,initialized,document,updated_at FROM telegram_access_state WHERE singleton=1').first()
 if(!row||!Number.isSafeInteger(row.revision)||row.revision<1||![0,1].includes(row.initialized))unsafe()
 let doc;try{doc=JSON.parse(row.document)}catch{unsafe()};validateDocument(doc)
 if(!row.initialized&&(doc.enabled||doc.account_id!==null||doc.mode!=='allowlist'||Object.keys(doc.permissions).length||Object.keys(doc.categories).length))unsafe()
 return {policy:{mode:doc.mode,enabled:doc.enabled,revision:row.revision,account_id:doc.account_id,migrated_from_static:!!row.initialized,updated_at:row.updated_at},categories:doc.categories,permissions:doc.permissions}
}
// Pure evaluator, also used in the browser. The browser never supplies authorization facts.
export function effectiveAccess(state,chat){
 const explicit=Object.hasOwn(state.permissions,chat.chat_id)?state.permissions[chat.chat_id]:'inherit'
 if(!state.policy.migrated_from_static||!state.policy.enabled)return {allowed:false,source:'global',explicit}
 if(!chat.supported||!['private','bot','group','supergroup','channel','saved'].includes(chat.kind)||typeof chat.archived!=='boolean')return {allowed:false,source:'unsupported',explicit}
 if(explicit==='deny')return {allowed:false,source:'explicit',explicit}
 // Migration aliases come only from the live catalog. A known denied predecessor stays denied.
 if((chat.migrated_from??[]).some(id=>state.permissions[id]==='deny'))return {allowed:false,source:'migration',explicit}
 // A formerly excluded basic group can become a supergroup and disappear from dialogs.
 // Do not automatically open an unverified supergroup in that situation; explicit approval is required.
 if(chat.kind==='supergroup'&&explicit!=='allow'&&chat.migration_review)
   return {allowed:false,source:'migration_review',explicit}
 if(explicit==='allow')return {allowed:true,source:'explicit',explicit}
 if(state.policy.mode==='allowlist')return {allowed:false,source:'global',explicit}
 if(chat.archived&&state.categories.archived==='deny')return {allowed:false,source:'category',explicit}
 const category=state.categories[chat.kind]??'inherit'
 if(category==='deny')return {allowed:false,source:'category',explicit}
 if(category==='allow'||(chat.archived&&state.categories.archived==='allow'))return {allowed:true,source:'category',explicit}
 return {allowed:true,source:'global',explicit}
}
export function assertAllowed(state,chat){const x=effectiveAccess(state,chat);if(!x.allowed)throw failure('CHAT_NOT_ALLOWED');return x}
function validatePatch(body,allowed){if(!plain(body)||Object.keys(body).some(k=>!allowed.includes(k))||!Number.isSafeInteger(body.revision)||body.revision<1)invalid()}
function document(state){return {mode:state.policy.mode,enabled:state.policy.enabled,account_id:state.policy.account_id,categories:{...state.categories},permissions:{...state.permissions}}}
async function commit(env,old,doc,initialized=1){
 validateDocument(doc);const raw=JSON.stringify(doc)
 if(raw.length>524288)throw failure('RESPONSE_LIMIT')
 if(old.policy.revision>=Number.MAX_SAFE_INTEGER)unsafe()
 const result=await db(env).prepare("UPDATE telegram_access_state SET document=?, initialized=?, revision=revision+1, updated_at=datetime('now') WHERE singleton=1 AND revision=? AND initialized=?").bind(raw,initialized,old.policy.revision,Number(old.policy.migrated_from_static)).run()
 if(result.success!==true||![0,1].includes(result.meta?.changes))unsafe()
 if(result.meta.changes!==1)throw failure('BUSY')
 // Read current state (another committed edit may already be visible).
 return readPolicy(env)
}
async function checked(env,revision){const s=await readPolicy(env);if(s.policy.revision!==revision)throw failure('BUSY');if(!s.policy.migrated_from_static)throw failure('NOT_CONFIGURED');return s}
export function proposedPolicy(old,body){
 validatePatch(body,['revision','mode','enabled','categories','confirm'])
 if(body.mode!==undefined&&!['allowlist','denylist'].includes(body.mode))invalid()
 if(body.enabled!==undefined&&typeof body.enabled!=='boolean')invalid()
 if(body.confirm!==undefined&&typeof body.confirm!=='boolean')invalid()
 const doc=document(old)
 if(body.mode!==undefined)doc.mode=body.mode
 if(body.enabled!==undefined)doc.enabled=body.enabled
 if(body.categories!==undefined){
  if(!plain(body.categories))invalid()
  for(const [k,v] of Object.entries(body.categories)){
   if(!CATEGORIES.includes(k)||!decisions.has(v))invalid()
   if(v==='inherit')delete doc.categories[k];else doc.categories[k]=v
  }
 }
 return doc
}
export async function updatePolicy(env,body,accountId){
 validatePatch(body,['revision','mode','enabled','categories','confirm'])
 const old=await checked(env,body.revision),doc=proposedPolicy(old,body)
 if(doc.enabled){
  if(!Number.isSafeInteger(accountId)||accountId<1)throw failure('NOT_CONFIGURED')
  const id=String(accountId);if(doc.account_id!==null&&doc.account_id!==id)throw failure('UNSAFE_SESSION_STATE');doc.account_id=id
 }
 const expanding=(!old.policy.enabled&&doc.enabled)||(old.policy.mode==='allowlist'&&doc.mode==='denylist')||Object.keys(old.categories).some(k=>old.categories[k]==='deny'&&doc.categories[k]!=='deny')||Object.keys(doc.categories).some(k=>doc.categories[k]==='allow'&&old.categories[k]!=='allow')
 if(expanding&&body.confirm!==true)throw failure('ACCESS_DENIED')
 return commit(env,old,doc)
}
export async function updatePermissions(env,body){
 validatePatch(body,['revision','changes','confirm'])
 if(!Array.isArray(body.changes)||body.changes.length<1||body.changes.length>500||(body.confirm!==undefined&&typeof body.confirm!=='boolean'))invalid()
 const old=await checked(env,body.revision),doc=document(old),seen=new Set()
 for(const c of body.changes){
  if(!plain(c)||Object.keys(c).length!==2||!validChatId(c.chat_id)||!decisions.has(c.decision)||seen.has(c.chat_id))invalid()
  seen.add(c.chat_id)
  if(c.decision==='inherit')delete doc.permissions[c.chat_id];else doc.permissions[c.chat_id]=c.decision
 }
 if(Object.keys(doc.permissions).length>MAX_RULES)throw failure('RESPONSE_LIMIT')
 if(body.changes.length>1&&body.confirm!==true)throw failure('ACCESS_DENIED')
 return commit(env,old,doc)
}
export async function updateChat(env,body){validatePatch(body,['revision','chat_id','decision']);return updatePermissions(env,{revision:body.revision,changes:[{chat_id:body.chat_id,decision:body.decision}]})}
export async function migrateStatic(env,raw,revision){
 if(!Number.isSafeInteger(revision)||revision<1)invalid()
 const s=await readPolicy(env);if(s.policy.migrated_from_static)return s
 if(s.policy.revision!==revision)throw failure('BUSY')
 let entries;try{entries=JSON.parse(raw??'[]')}catch{unsafe()}
 if(!Array.isArray(entries)||entries.length>128)unsafe()
 const doc=document(s)
 for(const x of entries){
  if(!plain(x)||!['group','channel','supergroup'].includes(x.kind)||Object.keys(x).some(k=>!['kind','title','id','access_hash'].includes(k))||typeof x.id!=='string'||typeof x.title!=='string'||!x.title.trim()||x.title.length>128)unsafe()
  const id=(x.kind==='group'?'group:':'channel:')+x.id
  if(!validChatId(id)||own(doc.permissions,id))unsafe()
  if(x.kind==='group'){if(x.access_hash!==undefined)unsafe()}
  else{if(typeof x.access_hash!=='string'||!/^(-?[1-9][0-9]{0,18}|0)$/.test(x.access_hash))unsafe();const h=BigInt(x.access_hash);if(BigInt.asIntN(64,h)!==h)unsafe()}
  doc.permissions[id]='allow'
 }
 // An explicit owner action is required to resume reading after import.
 return commit(env,s,doc)
}
