// Real workerd/D1 acceptance, using canonical built Worker and synthetic data only.
import {createHash} from 'node:crypto'
import {Miniflare} from 'miniflare'
import {readFile,readdir} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {lifeosTools,MCP_BUILD_ID} from '../lifeos/mcp.mjs'
import {EXPECTED_SYSTEM_KINDS,systemKindNames} from '../lifeos/test-system-kinds.mjs'
const root=path.resolve('dist/server')
const modules=[{type:'ESModule',path:path.join(root,'index.js'),contents:await readFile(path.join(root,'index.js'),'utf8')}]
for(const name of (await readdir(root)).filter(n=>n.endsWith('.wasm')))modules.push({type:'CompiledWasm',path:path.join(root,name),contents:await readFile(path.join(root,name))})
const base='https://local.invalid';const bindings={LIFEOS_ENABLED:'1',LIFEOS_MCP_ENABLED:'1',TELEGRAM_OWNER_ID:'synthetic-owner',TELEGRAM_SITES_INGRESS:'accepted-private-dispatch-risk',TELEGRAM_MODE:'diagnostic',TELEGRAM_GENERATION:'1',TELEGRAM_ALLOWLIST:'[]'}
const opts={modules,modulesRoot:root,compatibilityDate:'2026-04-01',compatibilityFlags:['nodejs_compat'],bindings,d1Databases:['TELEGRAM_COORDINATOR'],outboundService:()=>new Response(null,{status:403})}
const mf=new Miniflare(opts)
try{
 const db=await mf.getD1Database('TELEGRAM_COORDINATOR');for(const name of ['0001_coordinator.sql','0002_access_policy.sql','0003_lifeos_core.sql','0004_lifeos_tree_changes.sql','0005_lifeos_subject_filter.sql','0006_lifeos_task_titles.sql','0007_lifeos_attachments.sql','0008_lifeos_note_capacity.sql','0011_lifeos_note_bodies.sql']){const sql=(await readFile('migrations/'+name,'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');await db.batch(sql.split(';').filter(x=>x.trim()).map(s=>db.prepare(s)))}
 await db.prepare('UPDATE telegram_gate SET generation=8,owner=? WHERE slot=1').bind('synthetic-lease').run();const telegram=async()=>[await db.prepare('SELECT * FROM telegram_gate').first(),await db.prepare('SELECT * FROM telegram_access_state').first()];const before=await telegram()
 let rpcId=0;async function rpc(method,params={},headers={}){const id=++rpcId;const r=await mf.dispatchFetch(base+'/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'synthetic-owner',...headers},body:JSON.stringify({jsonrpc:'2.0',id,method,params})});assert.equal(r.headers.get('cache-control'),'no-store');const j=await r.json();assert.equal(j.id,id);assert.ok(j.result,JSON.stringify(j));return j.result}
 async function call(op,args={},headers={}){const r=await rpc('tools/call',{name:'lifeos_'+op,arguments:args},headers);assert.deepEqual(JSON.parse(r.content[0].text),r.structuredContent);assert.equal(r.isError,r.structuredContent.status==='error');return r.structuredContent}
 const okay=x=>assert.equal(x.status,'ok',JSON.stringify(x));const original=['runtime_probe','telegram_transport_probe','batch_probe','ping','echo','get_test_messages','runtime_info','telegram_status','telegram_capabilities','mtproto_probe','telegram_query','telegram_attachment','telegram_media_probe','telegram_recover_coordinator'];const catalog=await rpc('tools/list');assert.deepEqual(new Set(catalog.tools.map(x=>x.name)),new Set([...original,...lifeosTools.map(x=>x.name)]));assert.equal(catalog.tools.length,31)
 const status=await call('status');okay(status);assert.equal(status.mcp_build_id,MCP_BUILD_ID);assert.equal(status.ready,true);assert.equal((await call('status',{}, {'oai-authenticated-user-id':'other'})).error.code,'AUTH_REQUIRED');assert.equal((await call('status',{}, {origin:'https://external.invalid'})).error.code,'ACCESS_DENIED');assert.deepEqual(systemKindNames((await call('schema')).system),EXPECTED_SYSTEM_KINDS)
 const digest=text=>createHash('sha256').update(text).digest('hex');
 const originalNote=await call('create',{kind:'JournalEntry',title:'Diary',mutation_key:'runtime_long_note',data:{body:'',date:'2026-11-30'}});
 okay(originalNote);
 const noteId=originalNote.record.id;
 const markdown='Ж'.repeat(32000)+' '.repeat(984);
 const begin=await call('note_edit_begin',{id:noteId,expected_revision:1,total_bytes:64984,sha256:digest(markdown),mutation_key:'runtime_begin_edit'});
 okay(begin);
 let offset=0;
 for(let pos=0;pos<markdown.length;pos+=4096){
   const text=markdown.slice(pos,pos+4096);
   const request={edit_id:begin.edit_id,offset_bytes:offset,text,mutation_key:'runtime_chunk_'+pos};
   const chunk=await call('note_edit_chunk',request);okay(chunk);
   assert.equal((await call('note_edit_chunk',request)).replayed,true);
   offset+=Buffer.byteLength(text);assert.equal(chunk.next_offset_bytes,offset);
 }
 assert.equal((await call('note_stat',{id:noteId})).body_bytes,0);
 const published=await call('note_edit_commit',{edit_id:begin.edit_id,mutation_key:'runtime_publish'});
 okay(published);assert.equal(published.body_sha256,digest(markdown));
 const suffix='\\'.repeat(8192);
 const append={id:noteId,expected_revision:2,text:suffix,mutation_key:'runtime_append'};
 const appended=await call('note_append',append);okay(appended);
 assert.equal((await call('note_append',append)).replayed,true);
 assert.equal((await call('get',{id:noteId})).record.body_omitted,true);
 let next=null,assembled='';
 do{
   const output=await rpc('tools/call',{name:'lifeos_note_read',arguments:{id:noteId,cursor:next}});
   assert.ok(Buffer.byteLength(JSON.stringify(output))<32768);
   const part=output.structuredContent;okay(part);
   assert.equal(part.offset_bytes,Buffer.byteLength(assembled));
   assembled+=part.text;next=part.next_cursor;
 }while(next);
 assert.equal(digest(assembled),digest(markdown+suffix));
 const c=await call('create',{mutation_key:'runtime_collection_02',kind:'Collection',title:'Synthetic courses',data:{fields:[{key:'points',label:'Points',type:'number'},{key:'state',label:'Status',type:'select',options:['active','done']}]}});okay(c)
 const args={mutation_key:'runtime_subject_02',kind:'CollectionRecord',title:'Synthetic course',collection_id:c.record.id,data:{points:81,state:'active'}};const a=await call('create',args);okay(a);const {data,...rest}=args;const replay=await call('create',{...rest,data_json:JSON.stringify(data)});assert.equal(replay.replayed,true);assert.equal(replay.record.id,a.record.id)
 const id=a.record.id;const records=await call('list',{kind:'CollectionRecord',collection_id:c.record.id,full:true});assert.deepEqual(records.items,[a.record]);assert.deepEqual((await call('get',{id})).record,a.record)
 const write=title=>({id,expected_revision:1,title,mutation_key:'runtime_update_02_'+title});const results=await Promise.all([call('update',write('A')),call('update',write('B'))]);assert.equal(results.filter(x=>x.status==='ok').length,1);assert.equal(results.find(x=>x.status==='error').error.code,'REVISION_CONFLICT');const x=await call('archive',{id,expected_revision:2,mutation_key:'runtime_archive_02'});okay(x);assert.ok(x.record.archived_at);const y=await call('restore',{id,expected_revision:3,mutation_key:'runtime_restore_02'});okay(y);assert.equal(y.record.archived_at,null);assert.equal((await call('history',{id})).items.length,4);const log=await call('audit',{target_id:id});assert.ok(log.items.some(x=>x.channel==='mcp'&&x.outcome==='replayed'))
 const web=await mf.dispatchFetch(base+'/api/lifeos/v1/get',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'synthetic-owner','origin':base,'x-lifeos-client':'1','sec-fetch-site':'same-origin'},body:JSON.stringify({id})});assert.equal(web.status,200);assert.deepEqual((await web.json()).record,y.record);assert.deepEqual(await telegram(),before)
 // Verify actual preexisting media envelope without contacting Telegram.
 const preview=await call('schema',{preview:{date:'2026-12-07',time_zone:'Europe/Moscow',layout:[{key:'rows',title:'Rows',type:'cards',source:{kind:'CollectionRecord',collection_id:c.record.id}}]}});okay(preview);assert.equal(preview.preview.blocks[0].matched_count,1);assert.equal(preview.preview.blocks[0].aggregate,1);assert.equal(preview.preview.complete,true)
 const media=await rpc('tools/call',{name:'telegram_media_probe',arguments:{format:'image'}});assert.equal(media.content[1].type,'image');assert.equal(media.content[1].mimeType,'image/png');assert.deepEqual(await telegram(),before)

 console.log('LifeOS Stage 02 workerd/D1 acceptance: PASS (synthetic only), 31 tools, cross-channel data, Telegram state preserved.')
}finally{await mf.dispose()}
