import Long from 'long'
import {failure} from '../service/errors.mjs'
export const MAX_READ_BYTES=8*1024*1024
export const MAX_NATIVE_BYTES=2*1024*1024
export const CHUNK_BYTES=512*1024
export const MAX_FILE_SIZE=4*1024*1024*1024
export const MAX_TEXT_CHARS=16000
const fail=code=>{throw failure(code)}
const exact=(v,keys)=>v&&typeof v==='object'&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const idString=v=>Long.isLong(v)&&!v.isZero()?v.toString():null
const sizeNumber=v=>Long.isLong(v)?Number(v.toString()):v
const safeName=s=>typeof s==='string'?Array.from(s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[/\\]/g,'_')).slice(0,200).join(''):''
const mimeSafe=s=>typeof s==='string'&&s.length<=100&&/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(s)?s.toLowerCase():'application/octet-stream'
const validSize=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_FILE_SIZE
const photoSizes=p=>Array.isArray(p.sizes)?p.sizes.flatMap(s=>{
 if(!['photoSize','photoSizeProgressive'].includes(s?._)||typeof s.type!=='string'||!/^[a-zA-Z0-9]{1,4}$/.test(s.type)||!Number.isInteger(s.w)||!Number.isInteger(s.h)||s.w<1||s.h<1||s.w>65535||s.h>65535)return []
 const size=s._==='photoSize'?s.size:Array.isArray(s.sizes)&&s.sizes.length?Math.max(...s.sizes.slice(0,32)):null
 return validSize(size)&&size>0?[{type:s.type,size,w:s.w,h:s.h}]:[]
}).sort((a,b)=>b.w*b.h-a.w*a.h||b.size-a.size).slice(0,8):[]
function sources(m){
 if(m?._!=='message'||m.noforwards||m.media?.ttlSeconds!=null||m.media?.spoiler===true)return []
 const media=m.media
 if(media?._==='messageMediaDocument'&&media.document?._==='document'){
  const d=media.document,id=idString(d.id),size=sizeNumber(d.size)
  if(!id||!validSize(size))return []
  const mime=mimeSafe(d.mimeType)
  const name=safeName(d.attributes?.find(a=>a?._==='documentAttributeFilename')?.fileName)||`document-${id}`
  return [{object:d,thumbSize:'',metadata:{attachment_id:`document:${id}`,filename:name,mime_type:mime,size_bytes:size,kind:media.voice?'voice':media.video||media.round?'video':'document'}}]
 }
 if(media?._==='messageMediaPhoto'&&media.photo?._==='photo'){
  const p=media.photo,id=idString(p.id);if(!id)return []
  return photoSizes(p).map(s=>({object:p,thumbSize:s.type,metadata:{attachment_id:`photo:${id}:${s.type}`,filename:`photo-${id}-${s.type}.jpg`,mime_type:'image/jpeg',size_bytes:s.size,kind:'photo',width:s.w,height:s.h}}))
 }
 return []
}
export function attachmentMetadata(m){return sources(m).map(x=>x.metadata)}
const resolvedSet=new WeakSet()
export function resolveAttachment(message,chat,messageId,attachmentId){
 const p=message?.peerId,raw=p?._==='peerChannel'?`channel:${p.channelId}`:p?._==='peerChat'?`group:${p.chatId}`:p?._==='peerUser'?`user:${p.userId}`:null
 if(!raw||raw!==chat.raw_key||message.id!==messageId)fail('ATTACHMENT_NOT_FOUND')
 const hit=sources(message).find(x=>x.metadata.attachment_id===attachmentId)
 if(!hit)fail('ATTACHMENT_NOT_FOUND')
 const d=hit.object
 if(!idString(d.accessHash)||!(d.fileReference instanceof Uint8Array)||!d.fileReference.length||d.fileReference.length>4096||!Number.isInteger(d.dcId)||d.dcId<1||d.dcId>5)fail('ATTACHMENT_UNAVAILABLE')
 const resolved={metadata:Object.freeze(hit.metadata),dcId:d.dcId,location:Object.freeze({_ :hit.metadata.kind==='photo'?'inputPhotoFileLocation':'inputDocumentFileLocation',id:d.id,accessHash:d.accessHash,fileReference:d.fileReference,thumbSize:hit.thumbSize})}
 Object.freeze(resolved);resolvedSet.add(resolved);return resolved
}
export function assertResolved(resolved){if(!resolvedSet.has(resolved))fail('UNSUPPORTED_OPERATION')}
export function assertFileRpc(r,resolved){
 assertResolved(resolved)
 if(!exact(r,['_','location','offset','limit'])||r._!=='upload.getFile'||r.location!==resolved.location||!Number.isSafeInteger(r.offset)||r.offset<0||r.offset%CHUNK_BYTES!==0||r.offset>=resolved.metadata.size_bytes||r.limit!==CHUNK_BYTES)fail('UNSUPPORTED_OPERATION')
}
export function byteWindow(resolved,mode,offset=0){
 assertResolved(resolved);const size=resolved.metadata.size_bytes
 if(!Number.isSafeInteger(offset)||offset<0||offset%CHUNK_BYTES!==0||offset>size||(size>0&&offset===size))fail('INVALID_ARGUMENT')
 if(mode==='read'){if(offset!==0)fail('INVALID_ARGUMENT');if(size>MAX_READ_BYTES)fail('ATTACHMENT_TOO_LARGE');return {offset:0,length:size}}
 if(mode==='download')return {offset,length:Math.min(MAX_NATIVE_BYTES,size-offset)}
 fail('INVALID_ARGUMENT')
}
export async function downloadBytes(resolved,window,{rpc,signal,checkPolicy}){
 assertResolved(resolved)
 if(!exact(window,['offset','length'])||!Number.isSafeInteger(window.offset)||!Number.isSafeInteger(window.length)||window.offset<0||window.offset%CHUNK_BYTES!==0||window.length<0||window.length>MAX_READ_BYTES||window.offset+window.length>resolved.metadata.size_bytes||window.length%CHUNK_BYTES!==0&&window.offset+window.length!==resolved.metadata.size_bytes)fail('INVALID_ARGUMENT')
 const bytes=new Uint8Array(window.length)
 for(let relative=0;relative<window.length;relative+=CHUNK_BYTES){
  signal?.throwIfAborted();await checkPolicy();signal?.throwIfAborted()
  const req={_:'upload.getFile',location:resolved.location,offset:window.offset+relative,limit:CHUNK_BYTES};assertFileRpc(req,resolved)
  const r=await rpc(req,signal)
  signal?.throwIfAborted()
  if(r?._==='upload.fileCdnRedirect')fail('ATTACHMENT_CDN_UNSUPPORTED')
  const expected=Math.min(CHUNK_BYTES,window.length-relative)
  if(r?._!=='upload.file'||!(r.bytes instanceof Uint8Array)||r.bytes.length!==expected)fail('ATTACHMENT_INCOMPLETE')
  bytes.set(r.bytes,relative)
 }
 await checkPolicy();signal?.throwIfAborted();return bytes
}
export function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
export function sniffImage(b){
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg'
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return 'image/png'
 if(b.length>=12&&String.fromCharCode(...b.subarray(0,4))==='RIFF'&&String.fromCharCode(...b.subarray(8,12))==='WEBP')return 'image/webp'
 if(b.length>=6&&['GIF87a','GIF89a'].includes(String.fromCharCode(...b.subarray(0,6))))return 'image/gif'
 return null
}
export function extractPlainText(bytes){
 let encoding='utf-8'
 if(bytes[0]===255&&bytes[1]===254)encoding='utf-16le'
 if(bytes[0]===254&&bytes[1]===255)encoding='utf-16be'
 let text;try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes)}catch{return null}
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))return null
 return text.replace(/\r\n?/g,'\n')
}
export function nativeBlock(meta,bytes,offset=0){
 const complete=offset===0&&bytes.length===meta.size_bytes
 const mime=complete?sniffImage(bytes):null
 if(mime)return {type:'image',data:base64(bytes),mimeType:mime}
 if(complete&&bytes.length>=12&&String.fromCharCode(...bytes.subarray(0,4))==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WAVE')return {type:'audio',data:base64(bytes),mimeType:'audio/wav'}
 if(complete&&bytes.length>=3&&String.fromCharCode(...bytes.subarray(0,3))==='ID3')return {type:'audio',data:base64(bytes),mimeType:'audio/mpeg'}
 // Resource is inert, not a clickable URL and not an alternate unguarded download endpoint.
 // Do not trust sender MIME for active content; keep unknown/active formats octet-stream.
 const safeMime=complete&&['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/vnd.djvu','application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint','application/rtf','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet','application/vnd.oasis.opendocument.presentation','audio/mpeg','audio/ogg','audio/wav'].includes(meta.mime_type)?meta.mime_type:'application/octet-stream'
 return {type:'resource',resource:{uri:`telegram-attachment:${encodeURIComponent(meta.attachment_id)}/${offset}/${bytes.length}`,mimeType:safeMime,blob:base64(bytes)}}
}
