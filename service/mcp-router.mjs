import {lifeosCatalog,isLifeOSTool,callLifeOSTool} from '../lifeos/mcp.mjs'
const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'"}
function json(value,status=200) { return new Response(JSON.stringify(value),{status,headers}) }
async function readBody(request) {
  const max = 32768
  if (Number(request.headers.get('content-length'))>max) return null
  const reader = request.body?.getReader()
  if (!reader) return ''
  let length=0
  const chunks=[]
  try {
    for (;;) {
      const {value,done} = await reader.read()
      if (done) break
      length+=value.byteLength
      if (length>max) { void reader.cancel().catch(()=>{}); return null }
      chunks.push(value)
    }
  } finally {reader.releaseLock()}
  const bytes=new Uint8Array(length)
  let offset=0
  for (const chunk of chunks) {bytes.set(chunk,offset); offset+=chunk.length}
  return bytes
}

// Shared production dispatcher. Existing Telegram calls retain their original semantics.
export function createMcpRouter({tools,callTool,mapError,nativeBlocks}) {
  const names=new Set(tools.map(tool=>tool.name))
  return async function dispatch(request,env,ctx,fallback){
    if (new URL(request.url).pathname!=='/mcp' || request.method!=='POST') return fallback(request,env,ctx)
    const raw=await readBody(request)
    if (raw===null) return json({error:'RESPONSE_LIMIT'},413)
    let msg
    try {msg=JSON.parse(new TextDecoder().decode(raw))} catch {return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},400)}
    const forward=()=>fallback(new Request(request.url,{method:'POST',headers:request.headers,body:raw,signal:request.signal}),env,ctx)
    if (msg?.method==='tools/list') {
      const response=await forward()
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return response
      const body=await response.clone().json()
      if (Array.isArray(body?.result?.tools)) {
        body.result.tools.push(...[...tools,...lifeosCatalog(env)].filter(t=>!body.result.tools.some(x=>x.name===t.name)))
        const h=new Headers(response.headers)
        for(const [k,v] of Object.entries(headers)) h.set(k,v)
        h.delete('content-length')
        return new Response(JSON.stringify(body),{status:response.status,headers:h})
      }
      return response
    }
    if (msg?.method!=='tools/call' || (!names.has(msg.params?.name) && !isLifeOSTool(msg.params?.name))) return forward()
    if (msg.jsonrpc!=='2.0' || !(typeof msg.id==='number' && Number.isSafeInteger(msg.id) || typeof msg.id==='string' && msg.id.length<=128))
      return json({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}},400)
    if (isLifeOSTool(msg.params?.name)) {
      const output=await callLifeOSTool(msg.params.name,msg.params,request,env)
      return json({jsonrpc:'2.0',id:msg.id,result:{isError:output.status==='error',content:[{type:'text',text:JSON.stringify(output)}],structuredContent:output}})
    }
    let output
    try {output=await callTool(msg.params.name,msg.params.arguments===undefined?{}:msg.params.arguments,request,env)}
    catch(error) {output={status:'error',terminal_error:mapError(error)}}
    return json({jsonrpc:'2.0',id:msg.id,result:{isError:output.status==='error',content:[{type:'text',text:JSON.stringify(output)},...(output.status==='error'?[]:nativeBlocks(output))],structuredContent:output}})
  }
}
