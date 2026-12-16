import {readPolicy,updatePolicy,updateChat,updatePermissions,policyHeaders,migrateStatic,effectiveAccess} from './policy.mjs'
import {publicChat} from './catalog.mjs'
import {failure,mapError} from '../service/errors.mjs'
import {authorize} from '../service/authorize.mjs'
import {telegramStatus} from '../service/status.mjs'
import {readCatalogForOwner} from '../service/data-plane.mjs'
import {recoverCoordinator} from '../service/coordinator.mjs'
import {adminPage} from './admin-page.mjs'
const baseHeaders={...policyHeaders,'cross-origin-resource-policy':'same-origin','x-frame-options':'DENY','permissions-policy':'camera=(), microphone=(), geolocation=()'}
function changeGuard(request){
 const url=new URL(request.url),site=request.headers.get('sec-fetch-site')
 if(request.headers.get('origin')!==url.origin||(site!==null&&site!=='same-origin')||request.headers.get('x-telegram-admin')!=='1')throw failure('ACCESS_DENIED')
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw failure('INVALID_ARGUMENT')
}
function json(x,status=200){return new Response(JSON.stringify(x),{status,headers:{...baseHeaders,'content-security-policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}})}
async function body(request){
 const max=65536
 if(Number(request.headers.get('content-length'))>max)throw failure('RESPONSE_LIMIT')
 const reader=request.body?.getReader();if(!reader)throw failure('INVALID_ARGUMENT')
 const chunks=[];let total=0
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){void reader.cancel().catch(()=>{});throw failure('RESPONSE_LIMIT')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw failure('INVALID_ARGUMENT')}
}
const statusFor=code=>({AUTH_REQUIRED:401,ACCESS_DENIED:403,BUSY:409,NOT_CONFIGURED:409,UNSAFE_SESSION_STATE:409,RESPONSE_LIMIT:413,FLOOD_WAIT:429,INTERNAL_ERROR:500,RPC_TIMEOUT:504,CONNECTION_TIMEOUT:504}[code]??400)
export function createAdminHandler(createSessionClient,sessionAccountId){return async function adminFetch(request,env,ctx){
 const url=new URL(request.url),path=url.pathname
 if(path!=='/admin'&&!path.startsWith('/admin/'))return null
 try{
  authorize(request,env)
  if(path==='/admin'&&request.method==='GET'){
   const nonce=crypto.randomUUID().replaceAll('-','')
   return new Response(adminPage(nonce),{headers:{...baseHeaders,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}})
  }
  if(path==='/admin/api/status'&&request.method==='GET')return json(await telegramStatus(env))
  if(path==='/admin/api/policy'&&request.method==='GET')return json(await readPolicy(env))
  if(path==='/admin/api/chats'&&request.method==='GET'){
   const result=await readCatalogForOwner(env,request.signal,createSessionClient,ctx)
   if(result.status!=='ok')return json(result,statusFor(result.terminal_error.code))
   const state=await readPolicy(env)
   if(state.policy.revision!==result.policy_revision)throw failure('BUSY')
   return json({status:'ok',state,catalog_rpcs:result.catalog_rpcs,migration_checked_group_ids:result.migration_checked_group_ids,chats:result.chats.map(c=>({...publicChat(c),...effectiveAccess(state,c)}))})
  }
  const methods={'/admin/api/policy':'PUT','/admin/api/chat-permission':'PUT','/admin/api/bulk-permissions':'PUT','/admin/api/migrate':'POST','/admin/api/coordinator/recover':'POST'}
  if(!Object.hasOwn(methods,path))return json({status:'error',error:{code:'UNSUPPORTED_OPERATION'}},404)
  if(methods[path]!==request.method)return json({status:'error',error:{code:'UNSUPPORTED_OPERATION'}},405)
  changeGuard(request);const b=await body(request)
  if(path==='/admin/api/coordinator/recover')return json(await recoverCoordinator(env,b))
  if(path==='/admin/api/policy'){
   let accountId;try{accountId=sessionAccountId(env)}catch{}
   return json(await updatePolicy(env,b,accountId))
  }
  if(path==='/admin/api/chat-permission')return json(await updateChat(env,b))
  if(path==='/admin/api/bulk-permissions')return json(await updatePermissions(env,b))
  if(path==='/admin/api/migrate'){
   if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==1||!Object.hasOwn(b,'revision'))throw failure('INVALID_ARGUMENT')
   return json(await migrateStatic(env,env.TELEGRAM_ALLOWLIST,b.revision))
  }
  throw failure('UNSUPPORTED_OPERATION')
 }catch(e){const error=mapError(e);return json({status:'error',error},statusFor(error.code))}
}}
