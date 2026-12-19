import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,count,audit,expectError} from './test-fixture.mjs'
import {createMcpRouter} from '../service/mcp-router.mjs'
import {lifeosTools,MCP_BUILD_ID} from './mcp.mjs'
import {EXPECTED_SYSTEM_KINDS,systemKindNames} from './test-system-kinds.mjs'
const base='https://local.invalid'
const legacyNames=['runtime_probe','telegram_transport_probe','batch_probe','ping','echo','get_test_messages','runtime_info']
const telegramNames=['telegram_status','telegram_capabilities','mtproto_probe','telegram_query','telegram_attachment','telegram_media_probe']
const lifeosNames=['status','schema','get','list','create','update','archive','restore','audit','history','note_stat','note_read','note_append','note_edit_begin','note_edit_chunk','note_edit_commit','note_edit_abort'].map(x=>'lifeos_'+x)
const mkTools=names=>names.map(name=>({name,inputSchema:{type:'object',properties:{}}}))
function transport(){
 const f=fixture();let calls=[],forwards=[];const tools=mkTools(telegramNames)
 const router=createMcpRouter({tools,async callTool(name,args,req,env){calls.push({name,args,owner:req.headers.get('oai-authenticated-user-id')});if(name==='telegram_media_probe')return {status:'ok',synthetic:true};if(name==='telegram_status')throw Object.assign(Error('private'),{code:'AUTH_REQUIRED'});return {status:'ok',name}},mapError:e=>({code:e.code}),nativeBlocks:x=>x.synthetic?[{type:'image',data:'AA==',mimeType:'image/png'}]:[]})
 const fallback=async(req)=>{let url=new URL(req.url);if(url.pathname!=='/mcp'||req.method!=='POST'){forwards.push({path:url.pathname,method:req.method});return new Response('legacy',{status:202})}const m=await req.json();forwards.push(m);if(!Object.hasOwn(m,'id'))return new Response(null,{status:204});const result=m.method==='tools/list'?{tools:mkTools(legacyNames)}:{legacy:true};return Response.json({jsonrpc:'2.0',id:m.id,result},{headers:{'cache-control':'no-store'}})}
 async function rpc(message,opts={}){const req=new Request(base+(opts.path??'/mcp'),{method:opts.method??'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'synthetic-owner',...opts.headers},...((opts.method??'POST')==='POST'&&{body:opts.body??JSON.stringify(message)})});return router(req,f.env,undefined,fallback)}
 async function call(op,args={},opts={}){const r=await rpc({jsonrpc:'2.0',id:opts.id??'call-1',method:'tools/call',params:{name:'lifeos_'+op,arguments:args,...opts.params}},opts);const body=await r.json();assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(body.id,opts.id??'call-1');assert.equal(body.jsonrpc,'2.0');const out=body.result.structuredContent;assert.deepEqual(JSON.parse(body.result.content[0].text),out);assert.equal(body.result.isError,out.status==='error');return out}
 async function list(){return (await (await rpc({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})).json()).result.tools}
 return {...f,calls,forwards,rpc,callMcp:call,list}
}
const assertOk=r=>assert.equal(r.status,'ok',JSON.stringify(r));
test('catalog includes 13 original tools and Telegram recovery and advertises 17 unique LifeOS tools only with both flags',async()=>{const f=transport();const all=await f.list();assert.deepEqual(all.map(x=>x.name),[...legacyNames,...telegramNames,'telegram_recover_coordinator',...lifeosNames]);assert.equal(new Set(all.map(x=>x.name)).size,31);for(const t of lifeosTools){assert.equal(t.inputSchema.type,'object');assert.equal(t.inputSchema.additionalProperties,false);assert.equal(t.annotations.readOnlyHint,!['lifeos_create','lifeos_update','lifeos_archive','lifeos_restore','lifeos_note_append','lifeos_note_edit_begin','lifeos_note_edit_chunk','lifeos_note_edit_commit','lifeos_note_edit_abort'].includes(t.name))}f.env.LIFEOS_MCP_ENABLED='0';assert.equal((await f.list()).length,14);f.env.LIFEOS_MCP_ENABLED='1';f.env.LIFEOS_ENABLED='0';assert.equal((await f.list()).length,14);assert.equal(count(f,'lifeos_requests'),0)})
test('existing list tool advertises exact subject_id filtering without adding a tool',()=>{const list=lifeosTools.find(t=>t.name==='lifeos_list');assert.equal(list.inputSchema.properties.subject_id.pattern,'^los_[0-9a-f]{32}$');assert.match(list.description,/Task and JournalEntry support exact subject_id/)})
test('status and schema are live, audited, no Telegram access',async()=>{const f=transport();const s=await f.callMcp('status');assertOk(s);assert.equal(s.mcp_build_id,MCP_BUILD_ID);assert.equal(s.ready,true);assert.equal(audit(f,s).channel,'mcp');const c=await f.callMcp('schema');assertOk(c);assert.deepEqual(systemKindNames(c.system),EXPECTED_SYSTEM_KINDS);assert.equal(f.calls.length,0);assert.equal(f.forwards.length,0)})
test('owner authorization and MCP activation are enforced independently of discovery',async()=>{const f=transport();for(const owner of ['','wrong-owner'])expectError(await f.callMcp('status',{}, {headers:{'oai-authenticated-user-id':owner}}),'AUTH_REQUIRED');f.env.LIFEOS_MCP_ENABLED='0';expectError(await f.callMcp('status'),'NOT_CONFIGURED');assert.equal(count(f,'lifeos_requests'),0);assert.equal((await f.call('status')).ready,true);f.env.LIFEOS_MCP_ENABLED='1';f.env.LIFEOS_ENABLED='0';expectError(await f.callMcp('status'),'NOT_CONFIGURED');assert.equal(count(f,'lifeos_requests'),1)})
test('MCP request rejects browser cross-origin, cross-site and non-JSON, audits authorized rejection',async()=>{const f=transport();for(const headers of [{origin:'https://other.invalid'},{origin:'null'},{'sec-fetch-site':'cross-site'}]){const r=await f.callMcp('create',{}, {headers});expectError(r,'ACCESS_DENIED');assert.equal(audit(f,r).outcome,'error')}const r=await f.callMcp('status',{}, {headers:{'content-type':'text/plain'}});expectError(r,'INVALID_ARGUMENT');assert.equal(audit(f,r).error_code,'INVALID_ARGUMENT');assertOk(await f.callMcp('status',{}, {headers:{origin:base,'sec-fetch-site':'same-origin'}}));assert.equal(count(f,'lifeos_records'),0)})
test('complete CRUD from MCP interoperates with browser Core and logs revision history',async()=>{const f=transport();const a=await f.callMcp('create',{mutation_key:'stage02_area_1',kind:'Area',title:'Учёба'});assertOk(a);const p=await f.callMcp('create',{mutation_key:'stage02_project_1',kind:'Project',title:'Проект',area_id:a.record.id});assertOk(p);const t=await f.callMcp('create',{mutation_key:'stage02_task_1',kind:'Task',title:'Лабораторная',area_id:a.record.id,project_id:p.record.id,data:{priority:'high'}});assertOk(t);const id=t.record.id;assert.deepEqual((await f.call('get',{id})).record,t.record);const list=await f.callMcp('list',{kind:'Task',query:'Лабораторная',full:true});assert.deepEqual(list.items,[t.record]);const u=await f.callMcp('update',{id,expected_revision:1,mutation_key:'stage02_update_1',data:{status:'doing'}});assertOk(u);assert.equal(u.record.data.priority,'high');const x=await f.callMcp('archive',{id,expected_revision:2,mutation_key:'stage02_archive_1'});assertOk(x);assert.ok(x.record.archived_at);const y=await f.callMcp('restore',{id,expected_revision:3,mutation_key:'stage02_restore_1'});assertOk(y);assert.equal(y.record.archived_at,null);assert.equal((await f.callMcp('get',{id})).record.revision,4);const h=await f.callMcp('history',{id,limit:2});assert.deepEqual(h.items.map(x=>x.revision),[4,3]);assert.deepEqual((await f.callMcp('history',{id,cursor:h.next_cursor})).items.map(x=>x.revision),[2,1]);const log=await f.callMcp('audit',{target_id:id});assert.ok(log.items.some(x=>x.channel==='web'));assert.ok(log.items.some(x=>x.channel==='mcp'));assert.equal(count(f,'lifeos_changes'),6);assert.equal(f.calls.length,0)})
test('dynamic collection schema and row data support object and JSON fallback; identical semantics replay',async()=>{const f=transport();const args={mutation_key:'stage02_collection',kind:'Collection',title:'Предметы',data:{fields:[{key:'points',label:'Баллы',type:'number'},{key:'state',label:'Статус',type:'status',options:['В процессе','Закрыт']}]}};const c=await f.callMcp('create',args);assertOk(c);const rowArgs={mutation_key:'stage02_subject',kind:'CollectionRecord',title:'Демо',collection_id:c.record.id,data:{points:81,state:'В процессе'}};const r=await f.callMcp('create',rowArgs);assertOk(r);const {data,...rest}=rowArgs;const replay=await f.callMcp('create',{...rest,data_json:JSON.stringify(data)});assertOk(replay);assert.equal(replay.replayed,true);assert.equal(replay.record.id,r.record.id);expectError(await f.callMcp('create',{...rest,data_json:'{"points":90,"state":"В процессе"}'}),'IDEMPOTENCY_CONFLICT');const invalid=await f.callMcp('update',{id:r.record.id,expected_revision:1,mutation_key:'stage02_bad_field',data:{points:'81'}});expectError(invalid,'INVALID_ARGUMENT');assert.equal(count(f,'lifeos_records'),2);assert.equal(count(f,'lifeos_changes'),2)})
test('bad tool arguments and alternate JSON are audited, cannot reach raw SQL or unknown operations',async()=>{const f=transport();for(const args of [null,[],true,{sql:'DROP TABLE telegram_gate'},{data_json:'{'},{data_json:'[]'},{data:{},data_json:'{}'}]){const r=await f.callMcp('create',args);expectError(r,'INVALID_ARGUMENT');assert.equal(audit(f,r).outcome,'error')}const r=await f.callMcp('status',{}, {params:{unexpected:'secret-canary'}});expectError(r,'INVALID_ARGUMENT');assert.ok(!JSON.stringify(f.sqlite.prepare('SELECT * FROM lifeos_requests').all()).includes('secret-canary'));assert.equal(count(f,'lifeos_changes'),0)})
test('the agent updates the same Estimated Balance metric as the browser without posting a transaction',async()=>{
 const f=transport();
 const created=await f.call('create',{kind:'Metric',title:'Estimated Balance',mutation_key:'balance_global',
  data:{date:'2026-03-20',value:125.23,unit:'RUB'}});
 assertOk(created);
 const found=await f.callMcp('list',{kind:'Metric',query:'Estimated Balance',include_archived:true,full:true});
 assert.deepEqual(found.items,[created.record]);
 const {id,revision}=found.items[0];
 const change={id,expected_revision:revision,mutation_key:'estimated_balance_agent_1',data:{value:-14.75,date:'2026-03-21'}};
 assertOk(await f.callMcp('update',change));
 assert.equal((await f.callMcp('update',change)).replayed,true);
 expectError(await f.call('update',{...change,mutation_key:'estimated_balance_stale',data:{value:0}}),'REVISION_CONFLICT');
 const updated=(await f.call('get',{id})).record;
 assert.deepEqual(updated.data,{date:'2026-03-21',value:-14.75,unit:'RUB'});
 for(const kind of ['Expense','Income']) assert.deepEqual((await f.call('list',{kind})).items,[]);
});

test('concurrent MCP/web mutations preserve CAS and retry receipt',async()=>{const f=transport();const t=(await f.callMcp('create',{mutation_key:'stage02_concur',kind:'Task',title:'Original'})).record;const a={id:t.id,expected_revision:1,title:'A',mutation_key:'stage02_concur_a'},b={...a,title:'B',mutation_key:'stage02_concur_b'};const r=await Promise.all([f.callMcp('update',a),f.call('update',b)]);assert.equal(r.filter(x=>x.status==='ok').length,1);expectError(r.find(x=>x.status==='error'),'REVISION_CONFLICT');const winner=r[0].status==='ok'?a:b;const replay=await f.callMcp('update',winner);assertOk(replay);assert.equal(replay.replayed,true);assert.equal(count(f,'lifeos_changes'),2)})
test('missing audit refuses writes; uncertain commit is recoverable by same key',async()=>{const f=transport();const a={mutation_key:'stage02_fault_1',kind:'Task',title:'Synthetic'};f.fault.audit=true;expectError(await f.callMcp('create',a),'AUDIT_UNAVAILABLE');assert.equal(count(f,'lifeos_records'),0);f.fault.audit=false;f.fault.afterCommit=true;const x=await f.callMcp('create',a);assertOk(x);f.fault.afterCommit=false;const y=await f.callMcp('create',a);assertOk(y);assert.equal(y.replayed,true);assert.equal(x.record.id,y.record.id);assert.equal(count(f,'lifeos_changes'),1)})
test('protocol parse and invalid envelope do not run LifeOS; request size bounded',async()=>{const f=transport();const msg={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'lifeos_create',arguments:{kind:'Task',title:'No',mutation_key:'stage02_bad_proto'}}};for(const m of [{...msg,jsonrpc:'1.0'},{...msg,id:null},{...msg,id:undefined}]){const r=await f.rpc(m);assert.equal(r.status,400);assert.equal((await r.json()).error.code,-32600)}const bad=await f.rpc(msg,{body:'{'});assert.equal((await bad.json()).error.code,-32700);const big=await f.rpc(msg,{body:' '.repeat(40000)});assert.equal(big.status,413);assert.equal(count(f,'lifeos_requests'),0)})
test('original Telegram dispatch, native blocks and fallback routes stay intact',async()=>{const f=transport();const rpc=(name,args)=>f.rpc({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});const media=await(await rpc('telegram_media_probe',{format:'image'})).json();assert.equal(media.result.content[1].type,'image');const denial=await(await rpc('telegram_status',{})).json();assert.equal(denial.result.structuredContent.terminal_error.code,'AUTH_REQUIRED');assert.equal((await(await rpc('ping',{})).json()).result.legacy,true);assert.equal((await(await rpc('lifeos_unknown',{})).json()).result.legacy,true);assert.equal((await f.rpc({}, {path:'/admin',method:'GET'})).status,202);assert.equal(f.calls.length,2);assert.equal(count(f,'lifeos_requests'),0)})
test('LifeOS operations never change Telegram coordinator or access state',async()=>{const f=transport();f.sqlite.exec("UPDATE telegram_gate SET generation=42,owner='synthetic-lease' WHERE slot=1");const snapshot=()=>JSON.stringify([f.sqlite.prepare('SELECT * FROM telegram_gate').all(),f.sqlite.prepare('SELECT * FROM telegram_access_state').all()]);const before=snapshot();const c=await f.callMcp('create',{mutation_key:'stage02_isolated',kind:'Capture',title:'Synthetic',data:{body:'Test'}});assertOk(c);assertOk(await f.callMcp('archive',{id:c.record.id,expected_revision:1,mutation_key:'stage02_isolated_archive'}));assert.equal(snapshot(),before);assert.equal(f.calls.length,0)})


test('MCP advertises and accepts long task titles without relaxing other record validation',async()=>{
 const f=transport();
 for(const op of ['create','update']){
  const title=lifeosTools.find(t=>t.name==='lifeos_'+op).inputSchema.properties.title;
  assert.equal(title.type,'string');assert.equal(Object.hasOwn(title,'maxLength'),false);
 }
 const title='Д'.repeat(10000);
 const args={kind:'Task',title,mutation_key:'mcp_long_title_create'};
 const created=await f.callMcp('create',args);assertOk(created);assert.equal(created.record.title,title);
 const replay=await f.callMcp('create',args);assert.equal(replay.replayed,true);assert.deepEqual(replay.record,created.record);
 const nextTitle='Ж'.repeat(10000);
 const updated=await f.callMcp('update',{id:created.record.id,expected_revision:1,title:nextTitle,mutation_key:'mcp_long_title_update'});assertOk(updated);
 assert.equal((await f.call('get',{id:created.record.id})).record.title,nextTitle);
 const history=await f.callMcp('history',{id:created.record.id,limit:1});
 assertOk(history);assert.equal(history.items[0].before.title,title);assert.equal(history.items[0].after.title,nextTitle);
 expectError(await f.callMcp('create',{kind:'Project',title:'x'.repeat(301),mutation_key:'mcp_long_project'}),'INVALID_ARGUMENT');
 f.sqlite.close();
});


test('MCP creates, lists and moves nested projects with the existing tools',async()=>{
 const f=transport();
 const parent=await f.callMcp('create',{kind:'Project',title:'Parent',mutation_key:'mcp_tree_parent'});assertOk(parent);
 const child=await f.callMcp('create',{kind:'Project',title:'Child',project_id:parent.record.id,mutation_key:'mcp_tree_child'});assertOk(child);
 const tasks=await f.callMcp('list',{kind:'Task',project_id:parent.record.id,full:true});assertOk(tasks);assert.deepEqual(tasks.items,[]);
 const children=await f.callMcp('list',{kind:'Project',project_id:parent.record.id,full:true});assertOk(children);assert.deepEqual(children.items,[child.record]);
 expectError(await f.callMcp('update',{id:parent.record.id,expected_revision:1,project_id:child.record.id,mutation_key:'mcp_tree_cycle'}),'INVALID_REFERENCE');
 const args={id:child.record.id,expected_revision:1,project_id:null,mutation_key:'mcp_tree_detach'};
 const detached=await f.callMcp('update',args);assertOk(detached);assert.equal(detached.record.project_id,null);
 assert.equal((await f.callMcp('update',args)).replayed,true);
 assert.equal(f.calls.length,0);f.sqlite.close();
});


test('MCP can set and reset project and area appearance using existing tools',async()=>{
 const f=transport();
 for(const kind of ['Project','Area']){
  const created=await f.callMcp('create',{kind,title:kind,mutation_key:'appearance_create_'+kind,data:{icon:'code',color:'green'}});assertOk(created);
  const updated=await f.callMcp('update',{id:created.record.id,expected_revision:1,mutation_key:'appearance_reset_'+kind,data:{icon:null,color:null}});assertOk(updated);
  assert.equal(updated.record.data.icon,null);assert.equal(updated.record.data.color,null);
  expectError(await f.callMcp('update',{id:created.record.id,expected_revision:2,mutation_key:'appearance_invalid_'+kind,data:{icon:'<svg/>'}}),'INVALID_ARGUMENT');
 }
 assert.equal(f.calls.length,0);f.sqlite.close();
});

test('MCP schema provides first-write recipes for both lists and round-trips timed tasks and notes',async()=>{
  const f=transport();
  const schema=await f.callMcp('schema');
  assertOk(schema);
  assert.ok(schema.note_actions.web_only.includes('folder passwords'));
  assert.match(schema.note_actions.privacy,/Owner MCP retains access/);
  const { lists }=schema.task_lists;
  assert.deepEqual(lists.map(item=>item.key),['reminders','shopping']);
  for (const {key,area_id,ensure_area} of lists) {
    const area=await f.callMcp('create',ensure_area);
    assertOk(area);
    assert.equal(area.record.id,area_id);
    assert.equal((await f.callMcp('create',ensure_area)).replayed,true);
    const section=await f.callMcp('create',{kind:'Section',title:key,mutation_key:f.mutation(),data:{scope_type:'area',scope_id:area_id}});
    assertOk(section);
    const data={section_id:section.record.id};
    if(key==='reminders')Object.assign(data,{scheduled_at:'2027-01-03T08:30:00.000Z',scheduled_has_time:true});
    const args={kind:'Task',mutation_key:f.mutation(),title:key,area_id,data};
    const task=await f.callMcp('create',args);
    assertOk(task);
    assert.equal((await f.callMcp('create',args)).replayed,true);
    const rows=await f.call('list',{kind:'Task',area_id,full:true});
    assert.deepEqual(rows.items,[task.record]);
  }
  const created=await f.callMcp('create',{kind:'JournalEntry',mutation_key:f.mutation(),title:'Note',data:{body:'one',date:'2026-12-14',folder:'Notes'}});
  assertOk(created);
  const edited=await f.callMcp('update',{id:created.record.id,expected_revision:1,mutation_key:f.mutation(),data:{body:'two'}});
  assertOk(edited);
  assert.equal((await f.call('get',{id:created.record.id})).record.data.body,'two');
  assert.deepEqual(f.calls,[]);
});

test('owner MCP can read and edit a locked folder through the public tool router',async()=>{
  const f=transport();
  const path='Protected';
  const data={date:'2026-12-14',folder:path,body:'one'};
  const {id}=await f.create('JournalEntry','Private note',data);
  assertOk(await f.call('folder_lock',{
    action:'set',note_scope:'journal',path,salt:crypto.randomUUID(),proof:'b'.repeat(64)
  },{headers:{'x-lifeos-session':crypto.randomUUID()}}));
  expectError(await f.call('get',{id}),'NOT_FOUND');
  const list=await f.callMcp('list',{kind:'JournalEntry',note_scope:'journal',full:true});
  assertOk(list);
  assert.deepEqual(list.items.map(x=>x.id),[id]);
  const edited=await f.callMcp('update',{id,expected_revision:1,mutation_key:f.mutation(),data:{body:'two'}});
  assertOk(edited);
  const updated=await f.callMcp('get',{id});
  assertOk(updated);
  assert.equal(updated.record.data.folder,path);
  assert.equal(updated.record.data.body,'two');
  expectError(await f.call('get',{id}),'NOT_FOUND');
  assert.deepEqual(f.calls,[]);
});

test('owner MCP can schedule, settle and restore finance plans without recording cash flow',async()=>{
  const f=transport();
  const schema=await f.callMcp('schema');
  const types=schema.system.FinancePlan.plan_type.options;
  assert.deepEqual(types,['monthly_income','monthly_expense','i_owe','owed_to_me']);
  for (const plan_type of types) {
    const data={plan_type,amount_minor:5000,currency:'RUB',date:'2026-12-31'};
    const args={kind:'FinancePlan',title:plan_type,mutation_key:f.mutation(),data};
    const created=await f.callMcp('create',args);
    assertOk(created);
    assert.equal((await f.callMcp('create',args)).replayed,true);
    const id=created.record.id;
    const updated=await f.callMcp('update',{id,expected_revision:1,mutation_key:f.mutation(),data:{closed:true}});
    assertOk(updated);
    assert.deepEqual(updated.record.data,{...data,closed:true});
    assertOk(await f.callMcp('archive',{id,expected_revision:2,mutation_key:f.mutation()}));
    assertOk(await f.callMcp('restore',{id,expected_revision:3,mutation_key:f.mutation()}));
  }
  for(const kind of ['Expense','Income']) assert.deepEqual((await f.callMcp('list',{kind})).items,[]);
  assert.deepEqual(f.calls,[]);
});

test('note transport accounts for both result copies, escaped text and request framing',async()=>{
  const f=transport();
  const rpc=(name,args)=>f.rpc({id:'"'.repeat(128),jsonrpc:'2.0',method:'tools/call',params:{name:'lifeos_'+name,arguments:args}});
  async function bounded(op,args){
    const raw=await (await rpc(op,args)).text();
    assert.ok(Buffer.byteLength(raw)<=32768);
    const result=JSON.parse(raw).result;
    const value=result.structuredContent;
    assertOk(value);
    assert.deepEqual(JSON.parse(result.content[0].text),value);
    return value;
  }
  const created=await bounded('create',{kind:'JournalEntry',title:'Transport',data:{date:'2026-11-30',body:''},mutation_key:f.mutation()});
  const id=created.record.id;
  const exact=JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'lifeos_note_stat',arguments:{id}}}).padEnd(32768);
  assertOk((await (await f.rpc(null,{body:exact})).json()).result.structuredContent);
  assert.equal((await f.rpc(null,{body:exact+' '})).status,413);
  const text='\u0001'.repeat(4096);
  assert.equal((await rpc('note_append',{id,expected_revision:1,text:text+text,mutation_key:f.mutation()})).status,413);
  await bounded('note_append',{id,expected_revision:1,text,mutation_key:f.mutation()});
  await bounded('note_append',{id,expected_revision:2,text,mutation_key:f.mutation()});
  const meta=await bounded('get',{id});
  assert.equal(meta.record.body_omitted,true);
  expectError(await f.callMcp('update',{id,expected_revision:3,mutation_key:f.mutation(),data:{body:''}}),'INVALID_STATE');
  let cursor=null,seen='';
  do{
    const page=await bounded('note_read',{id,cursor});
    assert.ok(page.text.length>0);
    seen+=page.text;
    cursor=page.next_cursor;
  }while(cursor);
  assert.equal(seen===text+text,true);
  for(let i=0;i<5;i++)await f.create('JournalEntry','Other '+i,{date:'2026-11-30',body:'x'.repeat(8100)});
  const ids=[];
  do{
    const result=await bounded('list',{kind:'JournalEntry',full:true,cursor});
    ids.push(...result.items.map(row=>row.id));
    cursor=result.next_cursor;
  }while(cursor);
  assert.equal(new Set(ids).size,6);
  assert.equal(ids.length,6);
});
