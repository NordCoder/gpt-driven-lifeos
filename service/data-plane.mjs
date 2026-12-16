import {LIMITS,prepareQuery,executeQuery,encodedResponseBytes} from '../query/index.mjs'
import {collectCatalog,MAX_CATALOG_RPCS} from '../access/catalog.mjs'
import {readPolicy,effectiveAccess} from '../access/policy.mjs'
import {coordinator} from './coordinator.mjs'
import {failure,mapError} from './errors.mjs'
import {runSession} from './lifecycle.mjs'
import {assertReadRpc} from '../mtproto/rpc-guard.mjs'
import {applicationReady} from './status.mjs'
function ready(env){if(env.TELEGRAM_MODE!=='coordinated'||!applicationReady(env)||!env.TELEGRAM_SESSION)throw failure('NOT_CONFIGURED')}
function errorResult(result,code,executionId){return {status:'error',...(executionId&&{execution_id:executionId}),terminal_error:typeof code==='string'?{code}:code,connection_closed:result?.connection_closed??false,...(result?.session_quarantined&&{session_quarantined:true})}}
export async function readCatalogForOwner(env,requestSignal,createSessionClient,ctx){
 ready(env)
 const policy=await readPolicy(env)
 const result=await runSession({gate:coordinator(env),create:()=>createSessionClient(env),requestSignal,budgetMs:30000,ctx,
  execute:async(client,signal)=>{
   if(policy.policy.account_id!==null&&policy.policy.account_id!==String(client.selfId))throw failure('CHAT_NOT_ALLOWED')
   const call=r=>{assertReadRpc(r);return client.rpc(r,signal)}
   const catalog=await collectCatalog({call,selfId:client.selfId,policy})
   return {status:'ok',...catalog,policy_revision:policy.policy.revision}
  }})
 if(result.status!=='ok'||result.connection_closed!==true)return errorResult(result,result.terminal_error??'UNSAFE_SESSION_STATE')
 // The catalog contains no message content; use the current policy on the admin response.
 return result
}
export async function queryTelegram(args,requestSignal,env,createSessionClient,ctx){
 ready(env)
 // Reject malformed arguments before any Telegram connection is attempted.
 const preplan=prepareQuery(args,null),policy=await readPolicy(env)
 if(!policy.policy.migrated_from_static||!policy.policy.enabled)throw failure('NOT_CONFIGURED')
 for(const op of preplan.operations)if(op.chat_id&&policy.permissions[op.chat_id]==='deny')throw failure('CHAT_NOT_ALLOWED')
 const revision=policy.policy.revision,executionId=crypto.randomUUID()
 const result=await runSession({gate:coordinator(env),create:()=>createSessionClient(env),requestSignal,budgetMs:preplan.execution_budget_ms,ctx,
  execute:async(client,signal)=>{
   if(policy.policy.account_id!==String(client.selfId)||(await readPolicy(env)).policy.revision!==revision)throw failure('CHAT_NOT_ALLOWED')
   let total=0
   const call=async r=>{
    if(signal.aborted)throw failure('RPC_TIMEOUT')
    if(total>=LIMITS.application_rpcs)throw failure('RESPONSE_LIMIT')
    assertReadRpc(r);total++
    return client.rpc(r,signal)
   }
   const catalog=await collectCatalog({call,selfId:client.selfId,policy,maxRpcs:MAX_CATALOG_RPCS})
   const allowed=new Map(catalog.chats.filter(c=>effectiveAccess(policy,c).allowed).map(c=>[c.chat_id,c]))
   // Direct IDs and all continuation cursors are checked against the live catalog.
   const plan=prepareQuery(args,allowed)
   if((await readPolicy(env)).policy.revision!==revision)throw failure('CHAT_NOT_ALLOWED')
   const output=await executeQuery(plan,{call,signal,executionId,mapError})
   output.stats.catalog_rpcs=catalog.catalog_rpcs
   output.stats.total_application_rpcs=total
   return output
  }})
 // Never return buffered content after a policy update, failed close, uncertain lease, or D1 failure.
 const current=await readPolicy(env)
 if(current.policy.revision!==revision||!current.policy.enabled)return errorResult(result,'CHAT_NOT_ALLOWED',executionId)
 if(result.status==='error'||result.connection_closed!==true)return errorResult(result,result.terminal_error??'UNSAFE_SESSION_STATE',executionId)
 if(encodedResponseBytes(result)>preplan.max_response_bytes)return errorResult(result,'RESPONSE_LIMIT',executionId)
 return result
}
