// Standalone acceptance harness. The Work integration wraps the real legacy entry.
import {extendWorker} from './transport.mjs'
export default extendWorker({async fetch(request){
  if (request.method==='POST' && new URL(request.url).pathname==='/mcp') {
    const m=await request.json()
    if(m?.method==='tools/list') return Response.json({jsonrpc:'2.0',id:m.id,result:{tools:[]}})
  }
  return new Response(null,{status:404})
}})
