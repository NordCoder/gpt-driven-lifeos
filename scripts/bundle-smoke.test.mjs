// Run only with scripts/offline-tests.mjs. Test-only exports do not enter deployment.zip.
import test from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {setup,activate,clientFixture,group,channel,user,args,op} from '../access/test-fixtures.mjs'
const {default:worker,Long,TlBinaryWriter,m2,writeStringSession,defaultProductionDc,__tgModules}=await import(pathToFileURL(process.env.TGMCP_TEST_VENDOR).href)
const req=(path,method='GET',body,owner='owner-fixture')=>new Request('https://fixture.invalid'+path,{method,headers:{'oai-authenticated-user-id':owner,...(method!=='GET'&&{'origin':'https://fixture.invalid','content-type':'application/json','x-telegram-admin':'1','sec-fetch-site':'same-origin'})},...(method!=='GET'&&{body:JSON.stringify(body)})})
const rpc=(env,name,args={},owner)=>worker.fetch(req('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},owner),env).then(r=>r.json())
test('linked Worker serves all 14 tools, exact build ID, owner checks, admin migration and actual session parser',async()=>{
 const {env}=setup();env.TELEGRAM_MODE='diagnostic';delete env.TELEGRAM_API_HASH;delete env.TELEGRAM_SESSION
 const list=await (await worker.fetch(req('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list'}),env)).json();assert.equal(list.result.tools.length,14);assert.ok(list.result.tools.some(x=>x.name==='telegram_recover_coordinator'));assert.ok(list.result.tools.every(x=>!x.name.startsWith('admin')));assert.ok(list.result.tools.find(t=>t.name==='telegram_query').inputSchema.properties.operations.items.oneOf.find(x=>x.properties.type.const==='get_messages_since').properties.since)
 const runtime=JSON.parse((await rpc(env,'runtime_info')).result.content[0].text);assert.equal(runtime.build_id,'telegram-mcp-1.2.0-universal-attachments');assert.equal(runtime.applicationVersion,'1.2.0')
 for(const [name,a] of [['ping',{}],['echo',{message:'fixture'}],['get_test_messages',{limit:1}],['batch_probe',{operations:[{delay_ms:0}]}],['telegram_capabilities',{}]])assert.ok(!(await rpc(env,name,a)).result.isError,name)
 assert.equal((await rpc(env,'telegram_status',{},'wrong')).result.structuredContent.terminal_error.code,'AUTH_REQUIRED')
 assert.equal((await rpc(env,'mtproto_probe')).result.structuredContent.terminal_error.code,'NOT_CONFIGURED')
 assert.equal((await rpc(env,'telegram_query',args('list_chats'))).result.structuredContent.terminal_error.code,'NOT_CONFIGURED')
 assert.equal((await worker.fetch(req('/admin','GET',undefined,'wrong'),env)).status,401)
 const page=await worker.fetch(req('/admin'),env);assert.equal(page.status,200);assert.ok((await page.text()).includes('Доступ к Telegram'))
 const migrated=await(await worker.fetch(req('/admin/api/migrate','POST',{revision:1}),env)).json();assert.equal(migrated.policy.migrated_from_static,true)
 // Synthetic structurally valid but UNAUTHORIZED session; it is only parsed, never opened.
 env.TELEGRAM_SESSION=writeStringSession({version:3,primaryDcs:defaultProductionDc,self:{userId:99,isBot:false},authKey:new Uint8Array(256).fill(7)})
 const result=await(await worker.fetch(req('/admin/api/policy','PUT',{revision:migrated.policy.revision,mode:'denylist',enabled:true,confirm:true,categories:{private:'deny'}}),env)).json();assert.equal(result.policy.account_id,'99');assert.equal(result.categories.private,'deny');assert.equal(result.policy.enabled,true)
 const status=(await rpc(env,'telegram_status')).result.structuredContent;assert.equal(status.policy_mode,'denylist');assert.equal(status.telegram_query_ready,false);assert.ok(!JSON.stringify(status).includes(env.TELEGRAM_SESSION));assert.equal((await worker.fetch(req('/admin/api/chat-permission','PUT',{revision:1,chat_id:'group:123',decision:'allow'}),env)).status,409)
})
test('actual linked query engine generates valid TL bytes for catalog and all peer variants',async()=>{
 const {env}=setup();await activate(env);const c=clientFixture({main:[group(1),channel(2),channel(3,'Super',{megagroup:true,broadcast:false}),user(4),user(99,'Self',{self:true})]})
 const query=__tgModules['service/data-plane.mjs'].queryTelegram
 for(const id of ['group:1','channel:2','channel:3','user:4','saved:99']){
  const r=await query({operations:[op('get_messages',id),op('get_message',id,{operation_id:'B',message_id:7}),op('search_messages',id,{operation_id:'C',query:'test'}),op('get_chat_info',id,{operation_id:'D'})]},null,env,c.factory);assert.equal(r.status,'ok',JSON.stringify(r))
 }
 for(const r of c.requests){const encoded=TlBinaryWriter.serializeObject(m2,r);assert.ok(encoded.byteLength>=4,r._);if(r._==='messages.getDialogs'){assert.equal(r.hash.isZero(),true);assert.ok(encoded.byteLength>16)}}
 const guard=__tgModules['mtproto/rpc-guard.mjs'].assertReadRpc;const extra={_:'messages.getChats',id:[1,2]};guard(extra);assert.ok(TlBinaryWriter.serializeObject(m2,extra).byteLength>4)
})
test('linked mtcute + actual WASM writes Test DC handshake frames and closes on abort, without network',async()=>{
 const old=globalThis.WebSocket,frames=[],endpoints=[],stop=new AbortController()
 globalThis.WebSocket=class extends EventTarget{readyState=0;constructor(url,protocol){super();endpoints.push([url,protocol]);setTimeout(()=>{this.readyState=1;this.dispatchEvent(new Event('open'))},1)}send(bytes){frames.push(bytes.byteLength);if(frames.length===2)setTimeout(()=>stop.abort(),1)}close(){if(this.readyState>=2)return;this.readyState=3;this.dispatchEvent(Object.assign(new Event('close'),{code:1000,wasClean:true}))}}
 try{
  const result=await __tgModules['mtproto/factory.mjs'].mtprotoProbe({TELEGRAM_API_ID:'1',TELEGRAM_API_HASH:'0'.repeat(32)},stop.signal)
  assert.deepEqual(endpoints,[['wss://venus.web.telegram.org/apiws_test','binary']],JSON.stringify(result));assert.equal(result.connection_closed,true,JSON.stringify(result));assert.equal(result.handshake_confirmed,false);assert.equal(frames[0],64);assert.ok(frames[1]>0)
 }finally{globalThis.WebSocket=old}
})
test('actual TL writer handles photo/document upload.getFile numeric offset and scoped export/import authorization',async()=>{
 const media=__tgModules['attachments/media.mjs'],id=Long.fromString('9223372036854775806'),accessHash=Long.fromString('-1234567890123456789'),peerId={_:'peerChat',chatId:7},chat={raw_key:'group:7'},mediaBase={id,accessHash,fileReference:Uint8Array.of(1,2,3),dcId:4};
 for(const [m,attachment_id] of [[{_:'messageMediaDocument',document:{_:'document',...mediaBase,size:1048580,mimeType:'application/octet-stream',attributes:[]}},'document:'+id],[{_:'messageMediaPhoto',photo:{_:'photo',...mediaBase,sizes:[{_:'photoSize',type:'x',w:1280,h:720,size:1048580}]}},'photo:'+id+':x']]){
  const r=media.resolveAttachment({_:'message',id:10,peerId,media:m},chat,10,attachment_id),q={_:'upload.getFile',location:r.location,offset:524288,limit:524288};media.assertFileRpc(q,r);const b=TlBinaryWriter.serializeObject(m2,q);assert.ok(b.byteLength>36);const v=new DataView(b.buffer,b.byteOffset,b.byteLength);assert.equal(v.getBigInt64(b.byteLength-12,true),524288n);assert.equal(v.getInt32(b.byteLength-4,true),524288)
 }
 for(const q of [{_:'auth.exportAuthorization',dcId:4},{_:'auth.importAuthorization',id,bytes:Uint8Array.of(1,2,3)}])assert.ok(TlBinaryWriter.serializeObject(m2,q).byteLength>=8)
})
test('linked Worker sends native MCP image/resources without embedding binary in text; only owner',async()=>{
 const {env}=setup();for(const [format,type] of [['image','image'],['pdf','resource'],['xlsx','resource']]){
 const r=(await rpc(env,'telegram_media_probe',{format})).result;assert.equal(r.isError,false);assert.equal(r.content[1].type,type);assert.ok(!r.content[0].text.includes('blob'));assert.ok(!r.content[0].text.includes('base64'));assert.deepEqual(JSON.parse(r.content[0].text),r.structuredContent)
 const wrong=(await rpc(env,'telegram_media_probe',{format},'wrong')).result;assert.equal(wrong.isError,true);assert.equal(wrong.content.length,1)
 }
})
