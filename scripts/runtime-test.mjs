import {Miniflare} from 'miniflare'
import {readFile,readdir,stat} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {coordinator} from '../service/coordinator.mjs'
const root=path.resolve('dist/server')
const files=await readdir(root)
const modules=[{type:'ESModule',path:path.join(root,'index.js'),contents:await readFile(path.join(root,'index.js'),'utf8')}]
for(const name of files.filter(n=>n.endsWith('.wasm'))) modules.push({type:'CompiledWasm',path:path.join(root,name),contents:await readFile(path.join(root,name))})
const started=performance.now()
const mf=new Miniflare({modules,modulesRoot:root,compatibilityDate:'2026-04-01',compatibilityFlags:['nodejs_compat'],
  bindings:{TELEGRAM_OWNER_ID:'synthetic-owner',TELEGRAM_SITES_INGRESS:'accepted-private-dispatch-risk',TELEGRAM_API_HASH:'leak-test-canary-not-a-credential',TELEGRAM_GENERATION:'1',TELEGRAM_MODE:'diagnostic',TELEGRAM_ALLOWLIST:'[]'},
  d1Databases:['TELEGRAM_COORDINATOR'],outboundService:()=>new Response(null,{status:403})})
try {
  const db=await mf.getD1Database('TELEGRAM_COORDINATOR')
  for(const name of ['0001_coordinator.sql','0002_access_policy.sql']){
    const sql=(await readFile('migrations/'+name,'utf8')).split('\n').filter(line=>!line.trim().startsWith('--')).join('\n')
    for(const statement of sql.split(';').filter(s=>s.trim()))await db.prepare(statement).run()
  }
  const admin=(route,method='GET',body)=>mf.dispatchFetch('https://local.invalid/admin'+route,{method,headers:{'oai-authenticated-user-id':'synthetic-owner',...(method!=='GET'&&{'origin':'https://local.invalid','content-type':'application/json','x-telegram-admin':'1','sec-fetch-site':'same-origin'})},...(method!=='GET'&&{body:JSON.stringify(body)})})
  const adminPage=await admin('')
  assert.equal(adminPage.status,200)
  assert.match(await adminPage.text(), /id="recover"/)
  const init=await (await admin('/api/policy')).json();assert.equal(init.policy.enabled,false);assert.equal(init.policy.revision,1)
  const migrated=await (await admin('/api/migrate','POST',{revision:1})).json();assert.equal(migrated.policy.migrated_from_static,true)
  const changed=await (await admin('/api/policy','PUT',{revision:migrated.policy.revision,mode:'denylist',categories:{private:'deny'},confirm:true})).json();assert.equal(changed.categories.private,'deny');assert.equal(changed.policy.enabled,false)
  const stale=await admin('/api/chat-permission','PUT',{revision:1,chat_id:'group:7',decision:'allow'});assert.equal(stale.status,409)
  assert.deepEqual((await (await admin('/api/policy')).json()).permissions,{})
  const post=async(method,params,owner)=>mf.dispatchFetch('https://local.invalid/mcp',{method:'POST',
    headers:{'content-type':'application/json',...(owner&&{'oai-authenticated-user-id':owner})},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
  const list=await (await post('tools/list',{})).json()
  const cold=performance.now()-started
  const original={ping:{},echo:{message:'ok'},get_test_messages:{limit:1},runtime_info:{},runtime_probe:{},telegram_transport_probe:{},batch_probe:{operations:[{delay_ms:0}]}}
  for(const [name,args] of Object.entries(original)){assert.ok(list.result.tools.some(t=>t.name===name));const r=await(await post('tools/call',{name,arguments:args})).json();assert.ok(r.result.content.length && !r.result.isError,name)}
  assert.deepEqual(list.result.tools.slice(-7).map(t=>t.name),['telegram_status','telegram_capabilities','mtproto_probe','telegram_query','telegram_attachment','telegram_media_probe','telegram_recover_coordinator'])
  for(const name of list.result.tools.slice(-7).map(t=>t.name)){
    const denial=await (await post('tools/call',{name,arguments:{}},'wrong-owner')).json()
    assert.equal(denial.result.structuredContent.terminal_error.code,'AUTH_REQUIRED')
  }
  const warm=performance.now()
  const status=await post('tools/call',{name:'telegram_status',arguments:{}},'synthetic-owner')
  assert.equal(status.headers.get('cache-control'),'no-store')
  const s=await status.text()
  assert.ok(!s.includes('leak-test-canary'))
  assert.equal(JSON.parse(s).result.structuredContent.mode,'diagnostic')
  assert.equal(JSON.parse(s).result.structuredContent.policy_mode,'denylist')
  assert.equal(JSON.parse(s).result.structuredContent.coordinator_state,'idle')
  assert.equal(JSON.parse(s).result.structuredContent.ingress_risk_accepted,true)
  assert.equal(JSON.parse(s).result.structuredContent.ingress_verified_by_operator,false)
  assert.equal((await mf.dispatchFetch('https://local.invalid/owner-setup',{headers:{'oai-authenticated-user-id':'synthetic-owner'}})).status,404)
  const elapsed=performance.now()-warm
  for (const [name,args,code] of [['telegram_status',{rpc:'messages.sendMessage'},'INVALID_ARGUMENT'],['telegram_query',{operations:[]},'NOT_CONFIGURED'],['mtproto_probe',{},'NOT_CONFIGURED']]){
    const r=await (await post('tools/call',{name,arguments:args},'synthetic-owner')).json()
    assert.equal(r.result.structuredContent.terminal_error.code,code)
  }
  assert.equal((await mf.dispatchFetch('https://local.invalid/telegram_query')).status,404)
  assert.equal((await mf.dispatchFetch('https://local.invalid/mcp',{method:'POST',body:' '.repeat(40000)})).status,413)
  const media=await(await post('tools/call',{name:'telegram_media_probe',arguments:{format:'image'}},'synthetic-owner')).json()
  assert.equal(media.result.content[1].type,'image');assert.equal(media.result.content[1].mimeType,'image/png')
  const extracted=await(await post('tools/call',{name:'telegram_media_probe',arguments:{format:'xlsx',delivery:'extract'}},'synthetic-owner')).json()
  assert.match(extracted.result.structuredContent.text,/СОСНА-7241/)
  if(process.env.TELEGRAM_ENABLE_PDF==='1'){
    const pdf=await(await post('tools/call',{name:'telegram_media_probe',arguments:{format:'pdf',delivery:'extract'}},'synthetic-owner')).json()
    assert.match(pdf.result.structuredContent.text,/ВЕТЕР-1936/);assert.match(pdf.result.structuredContent.text,/14:30/)
    const scan=await(await post('tools/call',{name:'telegram_media_probe',arguments:{format:'scan',delivery:'extract'}},'synthetic-owner')).json();assert.equal(scan.result.structuredContent.delivery,'no_extractable_text')
  }
  const gate=()=>coordinator({TELEGRAM_MODE:'coordinated',TELEGRAM_GENERATION:1,TELEGRAM_COORDINATOR:db})
  const results=await Promise.allSettled(Array.from({length:8},()=>gate().acquire()))
  const win=results.filter(x=>x.status==='fulfilled')
  assert.equal(win.length,1)
  assert.ok(results.filter(x=>x.status==='rejected').every(x=>x.reason.code==='BUSY'))
  await win[0].value.release()

  await db.prepare("UPDATE telegram_access_state SET document=json_set(document,'$.enabled',json('true'))").run()
  const policyBeforeRecovery=await db.prepare('SELECT * FROM telegram_access_state').first()
  const staleLease=await gate().acquire()
  const recoveryArgs={confirm_no_active_requests:true,policy_revision:policyBeforeRecovery.revision}
  const recoveryPath='/api/coordinator/recover'
  assert.equal((await admin(recoveryPath,'POST',{...recoveryArgs,confirm_no_active_requests:false})).status,400)
  assert.equal((await admin(recoveryPath,'POST',{...recoveryArgs,policy_revision:recoveryArgs.policy_revision+1})).status,409)
  const recovered=await admin(recoveryPath,'POST',recoveryArgs)
  assert.equal(recovered.status,200)
  assert.deepEqual(await recovered.json(),{status:'ok',generation:2})
  assert.deepEqual(await db.prepare('SELECT * FROM telegram_access_state').first(),policyBeforeRecovery)
  await assert.rejects(staleLease.release(),{code:'UNSAFE_SESSION_STATE'})

  const next=await coordinator({TELEGRAM_MODE:'coordinated',TELEGRAM_GENERATION:2,TELEGRAM_COORDINATOR:db}).acquire()
  const mismatched=await post('tools/call',{name:'telegram_recover_coordinator',arguments:recoveryArgs},'synthetic-owner')
  assert.equal((await mismatched.json()).result.structuredContent.terminal_error.code,'BUSY')
  await next.release()
  const sizes={}
  for(const name of files) sizes[name]=(await stat(path.join(root,name))).size
  console.log(JSON.stringify({emulator_boot_and_first_discovery_ms:Math.round(cold),warm_status_ms:Math.round(elapsed),status_response_bytes:Buffer.byteLength(s),sizes},null,2))
} finally {await mf.dispose()}
