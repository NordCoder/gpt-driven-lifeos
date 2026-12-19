import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture,audit,count,expectError} from './test-fixture.mjs';
import {withLifeOSUI,uiResponse} from './ui/http.mjs';
import {assets} from './ui/assets.generated.mjs';
import {validateLayout,selectRows,aggregate,groupRows,getValue,localDate} from './ui/config.mjs';
import {KINDS} from './schema.mjs';
import {callLifeOSTool} from './mcp.mjs';
const base='https://local.invalid';
const b=(source={kind:'Task'},extra={})=>({key:'tasks',type:'table',title:'Tasks',source,...extra});
test('UI is owner-only, fail-closed, isolated from existing routes, CSP, exact assets',async()=>{const f=fixture(),w=withLifeOSUI(f.worker);const req=(p,h={},method='GET')=>new Request(base+p,{method,headers:{'oai-authenticated-user-id':'synthetic-owner',...h}});assert.equal((await w.fetch(req('/lifeos'),f.env)).status,503);f.env.LIFEOS_UI_ENABLED='1';assert.equal((await w.fetch(req('/lifeos',{'oai-authenticated-user-id':'other'}),f.env)).status,401);for(const [p,file] of [['/lifeos','index.html'],['/lifeos/','index.html'],['/lifeos/assets/config.mjs','config.mjs'],['/lifeos/assets/presets.mjs','presets.mjs']]){const r=await w.fetch(req(p),f.env);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.ok(r.headers.get('content-security-policy').includes("script-src 'self'"));const body=await r.text(),expected=readFileSync(new URL('./ui/'+file,import.meta.url),'utf8');if(file==='index.html'){const nonce=body.match(/name="lifeos-style-nonce" content="([a-f0-9]{32})"/)?.[1];assert.ok(nonce);assert.equal(body,expected.replace('__LIFEOS_STYLE_NONCE__',nonce));const policy=r.headers.get('content-security-policy');assert.ok(policy.includes("style-src 'self' 'nonce-"+nonce+"'"));assert.ok(policy.includes("img-src 'self'"));assert.ok(!policy.includes("'unsafe-inline'"));}else assert.equal(body,expected);assert.equal(assets[file],readFileSync(new URL('./ui/'+file,import.meta.url),'utf8'));assert.equal((await w.fetch(req(p,{'oai-authenticated-user-id':'wrong'}),f.env)).status,401)}for(const p of ['/lifeos/workspace','/lifeos/workspace/']){const r=await w.fetch(req(p),f.env);assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/lifeos');assert.equal((await w.fetch(req(p,{'oai-authenticated-user-id':'wrong'}),f.env)).status,401)}for(const p of ['/lifeos/assets/app.mjs','/lifeos/assets/workspace.mjs','/lifeos/assets/style.css'])assert.equal((await w.fetch(req(p),f.env)).status,404);for(const p of ['/lifeos/assets/react-app.mjs','/lifeos/assets/react-app.css']){const r=await w.fetch(req(p),f.env);assert.equal(r.status,200);assert.equal(await r.text(),assets[p.split('/').at(-1)]);assert.equal((await w.fetch(req(p,{'oai-authenticated-user-id':'wrong'}),f.env)).status,401)}assert.equal((await w.fetch(req('/lifeos/unknown'),f.env)).status,404);assert.equal((await w.fetch(req('/lifeos',{},'POST'),f.env)).status,405);assert.equal((await w.fetch(req('/lifeos/assets/react-app.mjs',{'sec-fetch-site':'cross-site','sec-fetch-mode':'cors'}),f.env)).status,403);for(const p of ['/','/mcp','/admin','/lifeos-other'])assert.equal((await w.fetch(req(p),f.env)).status,202);assert.equal(count(f,'lifeos_requests'),0);f.env.LIFEOS_ENABLED='0';assert.equal((await w.fetch(req('/lifeos'),f.env)).status,503)});
test('WorkspacePage saves config through audited CRUD, CAS, receipt and history',async()=>{const f=fixture();const c=await f.create('Collection','Subjects',{fields:[{key:'points',type:'number',label:'Points'}]});const layout=[b({kind:'CollectionRecord',collection_id:c.id},{columns:[{field:'title'},{field:'data.points',format:'progress'}]}),{key:'note',type:'text',title:'Note',text:'<img src=x onerror=alert(1)>'}];const args={kind:'WorkspacePage',title:'Study',data:{layout},mutation_key:'page_create_001'};const r=await f.call('create',args);assert.equal(r.status,'ok');assert.deepEqual(r.record.data.layout,layout);assert.equal(audit(f,r).operation,'create');assert.equal((await f.call('create',args)).replayed,true);const updated=await f.update(r.record,{data:{layout:[...layout].reverse()}});assert.equal(updated.revision,2);expectError(await f.call('update',{mutation_key:'page_stale_001',id:r.record.id,expected_revision:1,data:{layout:[]}}),'REVISION_CONFLICT');assert.equal((await f.call('history',{id:r.record.id})).items.length,2)});
test('workspace config rejected for unsafe, malformed and unsupported operations; relation targets verified',async()=>{const f=fixture();const t=await f.create('Task','task');const tests=[[b({kind:'Task'},{html:'<script>'})],[b({kind:'Task'},{columns:[null]})],[b({kind:'Task'},{formulas:[{key:'unsafe',label:'X',op:'eval',left:1,right:2}]})],[b({kind:'Task'},{columns:[{field:'data.constructor'}]})],[b({kind:'Task'},{type:'calendar'})],[b({kind:'Task'},{type:'board'})],[b({kind:'Expense'},{type:'chart',group_by:'data.date',aggregation:'sum',value_field:'data.amount_minor'})],[b({kind:'CollectionRecord'})],[b(),b()],[b({kind:'WorkspacePage'})]];for(const layout of tests)expectError(await f.call('create',{kind:'WorkspacePage',title:'invalid',data:{layout},mutation_key:f.mutation()}),'INVALID_ARGUMENT');expectError(await f.call('create',{kind:'WorkspacePage',title:'invalid',data:{layout:[b({kind:'CollectionRecord',collection_id:t.id})]},mutation_key:f.mutation()}),'INVALID_REFERENCE')});
test('MCP can configure pages via same schema and audited transport; no extra tool or migration',async()=>{const f=fixture();const r=await callLifeOSTool('lifeos_create',{name:'lifeos_create',arguments:{kind:'WorkspacePage',title:'Page',mutation_key:'mcp_stage03_page',data_json:JSON.stringify({layout:[b()]})}},f.req('status'),f.env);assert.equal(r.status,'ok',JSON.stringify(r));assert.equal(audit(f,r).channel,'mcp');assert.deepEqual((await f.call('get',{id:r.record.id})).record,r.record);assert.equal(count(f,'lifeos_records'),1)});
test('data-only formulas, null handling, sort/filter, grouping, aggregate, date-only semantics',()=>{const rows=[{title:'B',data:{points:8,max:10,state:'open'}},{title:'A',data:{points:0,max:0,state:'closed'}},{title:'C',data:{points:5,max:10,state:'open'}},{title:'D',data:{points:null,max:10,state:'open'}}];const cfg=b({kind:'Task'},{formulas:[{key:'ratio',label:'Percent',op:'percent',left:'data.points',right:'data.max'}],filters:[{field:'data.state',op:'eq',value:'open'}],sort:{field:'calc.ratio',direction:'desc'},columns:[{field:'calc.ratio'}]});validateLayout([cfg],KINDS);assert.deepEqual(selectRows(rows,cfg).map(r=>r.title),['B','C','D']);assert.equal(getValue(rows[1],'calc.ratio',cfg.formulas),null);assert.equal(getValue(rows[0],'data.constructor'),null);assert.equal(aggregate(rows,{...cfg,aggregation:'avg',value_field:'calc.ratio'}),65);assert.equal(aggregate([],{aggregation:'sum',value_field:'data.points'}),null);assert.deepEqual(groupRows(rows,{group_by:'data.state'}).map(x=>[x[0],x[1].length]),[['closed',1],['open',3]]);assert.equal(localDate('2026-12-05'),'2026-12-05')});

test('Markdown analysis worker requires owner access and cannot fetch or import resources', async () => {
  const f = fixture();
  try {
    f.env.LIFEOS_UI_ENABLED = '1';
    const request = (owner) => new Request(base + '/lifeos/assets/markdown-worker.js', {
      headers: { 'oai-authenticated-user-id': owner },
    });
    assert.equal(uiResponse(request('other'), f.env).status, 401);
    const script = uiResponse(request('synthetic-owner'), f.env);
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /^text\/javascript/);
    const policy = script.headers.get('content-security-policy');
    assert.ok(policy.includes("default-src 'none'"));
    assert.ok(policy.includes("connect-src 'none'"));
    assert.equal(await script.text(), assets['markdown-worker.js']);
  } finally {
    f.sqlite.close();
  }
});

test('diagram renderer is owner-only and sandboxed with an exact parent frame route',async()=>{
 const f=fixture(),w=withLifeOSUI(f.worker);f.env.LIFEOS_UI_ENABLED='1';
 const req=(path,who='synthetic-owner')=>new Request(base+path,{headers:{'oai-authenticated-user-id':who}});
 const page=await w.fetch(req('/lifeos'),f.env);
 const policy=page.headers.get('content-security-policy');
 assert.ok(policy.includes('frame-src '+base+'/lifeos/diagram-renderer'));
 assert.ok(!policy.includes("'unsafe-inline'"));
 assert.equal((await w.fetch(req('/lifeos/diagram-renderer','other'),f.env)).status,401);
 const frame=await w.fetch(req('/lifeos/diagram-renderer'),f.env);
 assert.equal(frame.status,200);
 const framePolicy=frame.headers.get('content-security-policy');
 for(const directive of ["default-src 'none'","connect-src 'none'","img-src 'none'","font-src 'none'","frame-src 'none'","worker-src 'none'","sandbox allow-scripts","frame-ancestors 'self'"])assert.ok(framePolicy.includes(directive),framePolicy);
 assert.ok(!framePolicy.includes('allow-same-origin'));
 assert.equal(frame.headers.get('x-frame-options'),'SAMEORIGIN');
 const html=await frame.text();
 const nonce=html.match(/<script nonce="([a-f0-9]{32})">/)?.[1];
 assert.ok(nonce);
 assert.ok(framePolicy.includes("script-src 'nonce-"+nonce+"'"));
 assert.equal((await w.fetch(req('/lifeos/assets/diagram-frame.js'),f.env)).status,404);
 f.sqlite.close();
});
