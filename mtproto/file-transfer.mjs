import Long from 'long'
import {assertResolved,assertFileRpc,downloadBytes} from '../attachments/media.mjs'
import {failure} from '../service/errors.mjs'
// A transfer may use a fresh independently authenticated DC key, but never two live sockets.
// This helper is not exposed as MCP or as a generic raw RPC API.
export function fileTransfer({primary,primaryDc,selfId,createFileHandle}){
 let used=false,sealed=false,child
 async function close(){
  sealed=true
  // Seal both existing dial boundaries before yielding. Once sealed, a
  // suspended transfer cannot create a new child after our close receipt.
  const [a,b]=await Promise.all([primary.close(),child?child.close():true])
  return a===true&&b===true
 }
 async function transfer(resolved,window,{signal,checkPolicy}){
  assertResolved(resolved)
  if(used||sealed)throw failure('UNSAFE_SESSION_STATE');used=true
  const ensure=async()=>{if(sealed||signal?.aborted)throw failure('RPC_TIMEOUT');await checkPolicy();if(sealed||signal?.aborted)throw failure('RPC_TIMEOUT')}
  await ensure()
  let handle=primary
  if(resolved.dcId!==primaryDc){
   // No caller-supplied DC, token or RPC: both are derived from freshly resolved media.
   const auth=await primary.callRaw({_:'auth.exportAuthorization',dcId:resolved.dcId},signal)
   if(auth?._!=='auth.exportedAuthorization'||!Long.isLong(auth.id)||auth.id.isZero()||!(auth.bytes instanceof Uint8Array)||!auth.bytes.length||auth.bytes.length>65536)throw failure('ATTACHMENT_UNAVAILABLE')
   try{
    await ensure()
    if(await primary.close()!==true)throw failure('UNSAFE_SESSION_STATE')
    await ensure()
    // ensure() itself yields; close or abort may win before we resume.
    if(sealed||signal?.aborted)throw failure('RPC_TIMEOUT')
    child=createFileHandle(resolved.dcId);handle=child
    await child.open(signal);await ensure()
    const result=await child.callRaw({_:'auth.importAuthorization',id:auth.id,bytes:auth.bytes},signal)
    if(result?._!=='auth.authorization'||result.user?._!=='user'||result.user.id!==selfId||result.user.bot)throw failure('UNSAFE_SESSION_STATE')
   }finally{auth.bytes.fill(0)}
  }
  return downloadBytes(resolved,window,{signal,checkPolicy:ensure,rpc:(r,s)=>{assertFileRpc(r,resolved);return handle.callRaw(r,s)}})
 }
 return {transfer,close}
}
