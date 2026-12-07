// Test-only local HTTP fixture. Never publish this server or its synthetic identity injection.
import {createServer} from 'node:http'
import {createAdminHandler} from '../access/admin.mjs'
import {setup,clientFixture,group,channel,user} from '../access/test-fixtures.mjs'
const {env}=setup()
const c=clientFixture({main:[group(101,'Study group'),channel(202,'<img src=x onerror="window.__xss=1">'),user(303,'Private chat'),user(404,'Test bot',{bot:true}),user(99,'Self',{self:true})],archive:[group(505,'Archived group')]})
const admin=createAdminHandler(c.factory,()=>99)
let catalogRequests=0
const server=createServer(async(req,res)=>{
 try{
  const url=`http://127.0.0.1:${server.address().port}${req.url}`
  if(req.url==='/__fixture/stats'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({catalogRequests,rpcCount:c.requests.length}));return}
  if(req.url==='/admin/api/chats')catalogRequests++
  const chunks=[];for await(const chunk of req)chunks.push(chunk)
  const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(', '):v)
  headers.set('oai-authenticated-user-id','owner-fixture')
  const request=new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)&&{body:Buffer.concat(chunks)})})
  const result=await admin(request,env)??new Response('Not found',{status:404})
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()))
 }catch{res.writeHead(500);res.end('fixture error')}
})
server.listen(0,'127.0.0.1',()=>console.log(`http://127.0.0.1:${server.address().port}`))
