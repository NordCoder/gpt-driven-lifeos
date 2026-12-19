import {executeLifeOS} from './service.mjs'
import {MAX_NOTE_BODY_BYTES} from './domain/note-limits.mjs'
import {fail} from './schema.mjs'
const PREFIX='/api/lifeos/v1'
const HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin','x-frame-options':'DENY','content-security-policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}
const statusFor={STALE_CURSOR:409,INVALID_OFFSET:409,HASH_MISMATCH:409,NOTE_TOO_LARGE:413,CHUNK_TOO_LARGE:413,PROVIDER_UNAVAILABLE:502,AUTH_REQUIRED:401,ACCESS_DENIED:403,NOT_CONFIGURED:503,NOT_FOUND:404,INVALID_ARGUMENT:400,INVALID_REFERENCE:400,INVALID_STATE:409,REVISION_CONFLICT:409,IDEMPOTENCY_CONFLICT:409,IDENTITY_CONFLICT:409,SCHEMA_CONFLICT:409,COLLECTION_ARCHIVED:409,PLAN_CONFLICT:409,LIMIT_EXCEEDED:413,DATABASE_UNAVAILABLE:503,AUDIT_UNAVAILABLE:503,OUTCOME_UNKNOWN:503,UNSUPPORTED_OPERATION:404}
async function body(request,operation){const max=['note_replace','note_import'].includes(operation)?6*MAX_NOTE_BODY_BYTES+65536:65536;if(Number(request.headers.get('content-length'))>max)throw fail('LIMIT_EXCEEDED');const reader=request.body?.getReader();if(!reader)throw fail('INVALID_ARGUMENT');let total=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){void reader.cancel().catch(()=>{});throw fail('LIMIT_EXCEEDED')}chunks.push(value)}}finally{reader.releaseLock()}const data=new Uint8Array(total);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length}try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))}catch{throw fail('INVALID_ARGUMENT')}}
function guard(request,upload){const url=new URL(request.url),site=request.headers.get('sec-fetch-site');if(request.method!=='POST')throw fail('UNSUPPORTED_OPERATION');if(request.headers.get('origin')!==url.origin||(site!==null&&site!=='same-origin')||request.headers.get('x-lifeos-client')!=='1')throw fail('ACCESS_DENIED');if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==(upload?'application/octet-stream':'application/json'))throw fail('INVALID_ARGUMENT')}
// Deliberately intercept only the LifeOS namespace, before the existing Telegram wrapper.
export function withLifeOS(legacy){return {...legacy,async fetch(request,env,ctx){const url=new URL(request.url);if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return legacy.fetch(request,env,ctx);const operation=url.pathname.slice(PREFIX.length+1);const result=await executeLifeOS({request,env,channel:'web',operation,loadArgs:async()=>{const upload=operation==='attachment_upload';
 guard(request,upload);if(url.search)throw fail('INVALID_ARGUMENT');
 if(upload){
  const metadata=request.headers.get('x-lifeos-file');
  if(!metadata||metadata.length>4096)throw fail('INVALID_ARGUMENT');
  try{const parsed=JSON.parse(decodeURIComponent(metadata));if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))return parsed}catch{}
  throw fail('INVALID_ARGUMENT');
 }
 return body(request,operation)}});if(result.status==='ok'&&operation==='attachment_download'&&result.download instanceof Response)return result.download;return new Response(JSON.stringify(result),{status:result.status==='ok'?200:(statusFor[result.error.code]??500),headers:HEADERS})}}}
