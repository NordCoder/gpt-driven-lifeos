import {failure} from '../service/errors.mjs'
import {MAX_FILE_SIZE,MAX_NATIVE_BYTES,MAX_READ_BYTES,byteWindow,resolveAttachment,nativeBlock} from './media.mjs'
import {extractContent,textPage} from './extract.mjs'
import {getRawMessage} from '../query/gateway.mjs'
import {readPolicy,effectiveAccess} from '../access/policy.mjs'
import {collectCatalog,MAX_CATALOG_RPCS} from '../access/catalog.mjs'
import {runSession} from '../service/lifecycle.mjs'
import {coordinator} from '../service/coordinator.mjs'
import {assertReadRpc} from '../mtproto/rpc-guard.mjs'
import {applicationReady} from '../service/status.mjs'
import {LIMITS} from '../query/contracts.mjs'
const string=(minLength,maxLength,pattern)=>({type:'string',minLength,maxLength,pattern})
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum})
export const attachmentSchema={type:'object',additionalProperties:false,required:['chat_id','message_id','attachment_id'],properties:{
 chat_id:string(6,24,'^(channel|group|user|saved):[1-9][0-9]{0,15}$'),message_id:integer(1,2147483647),attachment_id:string(3,40,'^(document:-?[1-9][0-9]{0,18}|photo:-?[1-9][0-9]{0,18}:[a-zA-Z0-9]{1,4})$'),
 mode:{type:'string',enum:['info','read','download']},offset_bytes:integer(0,MAX_FILE_SIZE),text_offset:integer(0,2*1024*1024),expected_sha256:string(64,64,'^[0-9a-f]{64}$')
}}
const invalid=()=>{throw failure('INVALID_ARGUMENT')}
export function validateAttachmentArgs(a){
 if(!a||typeof a!=='object'||Array.isArray(a)||![Object.prototype,null].includes(Object.getPrototypeOf(a))||Object.keys(a).some(k=>!Object.hasOwn(attachmentSchema.properties,k))||attachmentSchema.required.some(k=>!Object.hasOwn(a,k)))invalid()
 for(const [k,v] of Object.entries(a)){const s=attachmentSchema.properties[k];if(s.type==='integer'){if(!Number.isSafeInteger(v)||v<s.minimum||v>s.maximum)invalid()}else if(typeof v!=='string'||(s.enum&&!s.enum.includes(v))||(s.pattern&&(!new RegExp(s.pattern).test(v)||v.length<s.minLength||v.length>s.maxLength)))invalid()}
 if(!Number.isSafeInteger(Number(a.chat_id.split(':')[1])))invalid()
 const mode=a.mode??'read';if(mode!=='download'&&a.offset_bytes!==undefined||mode!=='read'&&(a.text_offset!==undefined||a.expected_sha256!==undefined))invalid()
 return {...a,mode}
}
const native=new WeakMap()
export function nativeResult(output,blocks){if(blocks.length)native.set(output,blocks);return output}
export function nativeBlocks(output){return native.get(output)??[]}
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
const failResult=(r,code)=>({status:'error',terminal_error:typeof code==='string'?{code}:code,connection_closed:r?.connection_closed??false,...(r?.session_quarantined&&{session_quarantined:true})})
export async function attachmentTelegram(args,requestSignal,env,createSessionClient,ctx){
 if(env.TELEGRAM_MODE!=='coordinated'||!applicationReady(env)||!env.TELEGRAM_SESSION)throw failure('NOT_CONFIGURED')
 const op=validateAttachmentArgs(args),policy=await readPolicy(env),revision=policy.policy.revision
 if(!policy.policy.migrated_from_static||!policy.policy.enabled)throw failure('NOT_CONFIGURED')
 if(policy.permissions[op.chat_id]==='deny')throw failure('CHAT_NOT_ALLOWED')
 const checkPolicy=async()=>{const p=await readPolicy(env);if(p.policy.revision!==revision||!p.policy.enabled||!p.policy.migrated_from_static)throw failure('CHAT_NOT_ALLOWED')}
 const r=await runSession({gate:coordinator(env),create:()=>createSessionClient(env),requestSignal,budgetMs:LIMITS.execution_ms,ctx,execute:async(client,signal)=>{
  if(String(client.selfId)!==policy.policy.account_id)throw failure('CHAT_NOT_ALLOWED')
  await checkPolicy();let total=0
  const rpc=async req=>{signal.throwIfAborted();if(++total>LIMITS.application_rpcs)throw failure('RESPONSE_LIMIT');assertReadRpc(req);return client.rpc(req,signal)}
  const {chats}=await collectCatalog({call:rpc,selfId:client.selfId,policy,maxRpcs:MAX_CATALOG_RPCS})
  const chat=chats.find(c=>c.chat_id===op.chat_id);if(!chat||!effectiveAccess(policy,chat).allowed)throw failure('CHAT_NOT_ALLOWED')
  await checkPolicy()
  const message=await getRawMessage(chat,op.message_id,rpc),resolved=resolveAttachment(message,chat,op.message_id,op.attachment_id)
  const meta=resolved.metadata
  if(op.mode==='info')return {status:'ok',attachment:meta}
  const window=byteWindow(resolved,op.mode,op.offset_bytes??0)
  await checkPolicy();signal.throwIfAborted()
  if(typeof client.download!=='function')throw failure('ATTACHMENT_UNAVAILABLE')
  const bytes=await client.download(resolved,window,{signal,checkPolicy})
  if(!(bytes instanceof Uint8Array)||bytes.length!==window.length)throw failure('ATTACHMENT_INCOMPLETE')
  return {status:'ok',attachment:meta,window,bytes}
 }})
 // The coordinator lease and all sockets must be closed before parser/output work.
 await checkPolicy()
 if(r.status!=='ok'||r.connection_closed!==true)return failResult(r,r.terminal_error??'UNSAFE_SESSION_STATE')
 const {attachment:meta,window,bytes}=r
 const out={status:'ok',chat_id:op.chat_id,message_id:op.message_id,attachment:meta,connection_closed:true,content_trust:'untrusted'}
 if(op.mode==='info')return out
 const blocks=[]
 const digest=await sha(bytes)
 if(op.expected_sha256&&op.expected_sha256!==digest)throw failure('ATTACHMENT_UNAVAILABLE')
 if(op.mode==='download'){
  const end=window.offset+bytes.length,complete=window.offset===0&&end===meta.size_bytes
  Object.assign(out,{delivery:complete?'native_file':'native_file_part',offset_bytes:window.offset,bytes_returned:bytes.length,chunk_sha256:digest,complete,has_more:end<meta.size_bytes,...(end<meta.size_bytes&&{next_offset_bytes:end}),note:complete?'Native file content. Host interpretation is not guaranteed.':'Binary fragment in MCP resource; a client must assemble all fragments before interpreting the original.'})
  blocks.push(nativeBlock(meta,bytes,window.offset))
 }else{
  let extraction=null,parserError=null
  try{extraction=await extractContent(bytes,meta)}catch(e){parserError=['ATTACHMENT_PARSE_LIMIT','ATTACHMENT_MALFORMED'].includes(e?.code)?e.code:'ATTACHMENT_MALFORMED'}
  if(extraction){Object.assign(out,{delivery:'extracted_text',sha256:digest,...textPage(extraction,op.text_offset??0)});if(!extraction.text.length)out.warnings.push('No text extracted; visual content may still be present. Use native download.')}
  else{
   if(op.text_offset)throw failure('INVALID_ARGUMENT')
   Object.assign(out,{sha256:digest,...(parserError&&{parser_warning:parserError})})
   if(bytes.length<=MAX_NATIVE_BYTES){blocks.push(nativeBlock(meta,bytes));out.delivery='native_file';out.note='No server text extraction. Analyze the native image or resource if the host supports it; otherwise report that interpretation is unavailable.'}
   else{out.status='partial';out.delivery='download_parts_required';out.note='File exceeds the native payload budget. Use mode=download with offset_bytes; the client must assemble the binary resource parts.';out.next_offset_bytes=0}
  }
 }
 // No persistent data or cache. Re-read the same policy revision after extraction and encoding.
 await checkPolicy();requestSignal?.throwIfAborted()
 return nativeResult(out,blocks)
}
