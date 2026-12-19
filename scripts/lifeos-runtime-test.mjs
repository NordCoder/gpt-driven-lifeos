// Real workerd/D1 acceptance, only synthetic bindings and in-memory database.
import {legacyNote} from './legacy-note-fixture.mjs'
import {Miniflare} from 'miniflare'
import {readFile,readdir} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
const root=path.resolve('dist/server')
const modules=[{type:'ESModule',path:path.join(root,'index.js'),contents:await readFile(path.join(root,'index.js'),'utf8')}]
for(const name of (await readdir(root)).filter(n=>n.endsWith('.wasm')))modules.push({type:'CompiledWasm',path:path.join(root,name),contents:await readFile(path.join(root,name))})
const mf=new Miniflare({modules,modulesRoot:root,compatibilityDate:'2026-04-01',compatibilityFlags:['nodejs_compat'],bindings:{LIFEOS_ENABLED:'1',TELEGRAM_OWNER_ID:'synthetic-owner',TELEGRAM_SITES_INGRESS:'accepted-private-dispatch-risk',TELEGRAM_MODE:'diagnostic',TELEGRAM_GENERATION:'1',TELEGRAM_ALLOWLIST:'[]'},d1Databases:['TELEGRAM_COORDINATOR'],outboundService:()=>new Response(null,{status:403})})
try{
 const db=await mf.getD1Database('TELEGRAM_COORDINATOR');async function migrate(name){const text=(await readFile('migrations/'+name,'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');await db.batch(text.split(';').filter(x=>x.trim()).map(sql=>db.prepare(sql)))}
 await migrate('0001_coordinator.sql');await migrate('0002_access_policy.sql');await db.prepare('UPDATE telegram_gate SET generation=8,owner=? WHERE slot=1').bind('synthetic-lease').run();const telegram=async()=>[await db.prepare('SELECT * FROM telegram_gate').first(),await db.prepare('SELECT * FROM telegram_access_state').first()];const before=await telegram();await migrate('0003_lifeos_core.sql');await migrate('0004_lifeos_tree_changes.sql');await migrate('0005_lifeos_subject_filter.sql');assert.deepEqual(await telegram(),before);
 async function call(op,args={},overrides={}){const r=await mf.dispatchFetch('https://local.invalid/api/lifeos/v1/'+op,{method:'POST',headers:{'oai-authenticated-user-id':'synthetic-owner','origin':'https://local.invalid','x-lifeos-client':'1','sec-fetch-site':'same-origin','content-type':'application/json',...overrides},body:JSON.stringify(args)});assert.equal(r.headers.get('cache-control'),'no-store');return {http:r.status,...await r.json()}}
 const legacyArea=(await call('create',{mutation_key:'runtime_title_area',kind:'Area',title:'Migration area'})).record;
 const legacyProject=(await call('create',{mutation_key:'runtime_title_project',kind:'Project',title:'Migration project',area_id:legacyArea.id})).record;
 const legacyTaskArgs={mutation_key:'runtime_title_task',kind:'Task',title:'Migration task',area_id:legacyArea.id,project_id:legacyProject.id};
 const legacyTask=(await call('create',legacyTaskArgs)).record;
 const snapshot=async()=>Promise.all(['lifeos_records','lifeos_changes','lifeos_mutation_keys','lifeos_requests','lifeos_change_groups'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()));
 const old=await snapshot();
 await migrate('0006_lifeos_task_titles.sql');
 assert.deepEqual((await snapshot()).map(x=>x.results),old.map(x=>x.results));
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(await telegram(),before);
 const replay=await call('create',legacyTaskArgs);assert.equal(replay.replayed,true);assert.deepEqual(replay.record,legacyTask);
 const long='Д'.repeat(10000);const updated=await call('update',{id:legacyTask.id,expected_revision:1,mutation_key:'runtime_title_long_update',title:long});assert.equal(updated.status,'ok');assert.equal(updated.record.title,long);assert.equal((await call('history',{id:legacyTask.id})).items[0].after.title,long);
 await migrate('0007_lifeos_attachments.sql');
 const noteArgs={mutation_key:'runtime_note_legacy',kind:'JournalEntry',title:'Migration note',data:{date:'2026-12-13',body:'Original'},project_id:legacyProject.id};
 const note=await legacyNote(db,noteArgs);
 const noteBefore=await snapshot();
 await migrate('0008_lifeos_note_capacity.sql');
 await migrate('0009_lifeos_reminders.sql');
 await migrate('0010_lifeos_folder_locks.sql');
 assert.deepEqual((await snapshot()).map(x=>x.results),noteBefore.map(x=>x.results));
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(await telegram(),before);
 await migrate('0011_lifeos_note_bodies.sql');
 assert.equal((await call('get',{id:note.id})).record.data.body,'Original');
 assert.equal((await call('create',noteArgs)).record.data.body,'Original');
 const privateFolder={note_scope:'journal',path:'Test folder',salt:crypto.randomUUID(),proof:'b'.repeat(64)};
 const session={'x-lifeos-session':crypto.randomUUID()};
 const marker=await call('create',{kind:'NoteFolder',title:privateFolder.path,data:{folder:privateFolder.path},mutation_key:'runtime_lock_marker'});
 assert.equal(marker.status,'ok');
 assert.equal((await call('folder_lock',{...privateFolder,action:'set'})).status,'ok');
 assert.equal((await call('get',{id:marker.record.id})).error.code,'NOT_FOUND');
 assert.equal((await call('folder_lock',{...privateFolder,action:'unlock'},session)).status,'ok');
 assert.equal((await call('get',{id:marker.record.id},session)).record.title,privateFolder.path);
 assert.equal((await call('folder_lock',{...privateFolder,action:'remove'},session)).status,'ok');
 const large='Д'.repeat(22000);
 const noteUpdate={id:note.id,expected_revision:1,mutation_key:'runtime_note_large',data:{body:large}};
 const savedNote=await call('update',noteUpdate);assert.equal(savedNote.status,'ok');assert.equal(savedNote.record.body_omitted,true);assert.equal(savedNote.record.body_bytes,44000);
 assert.equal((await call('update',noteUpdate)).replayed,true);
 assert.equal((await call('history',{id:note.id})).items[0].after.body_omitted,true);
 assert.equal((await call('get',{id:note.id})).record.data.body,large);
 const full='🙂'.repeat(262144);
 const maxNote=await call('note_import',{kind:'JournalEntry',title:'Boundary',data:{date:'2026-11-30',body:full},mutation_key:'runtime_one_mib'});
 assert.equal(maxNote.status,'ok',maxNote.error?.code);
 assert.equal(maxNote.record.body_bytes,1048576);
 const exact=await call('get',{id:maxNote.record.id});
 assert.ok(exact.record?.data.body===full);
 assert.equal((await call('status')).ready,true);assert.equal((await call('status',{}, {'oai-authenticated-user-id':'other'})).http,401);assert.equal((await call('status',{}, {origin:'https://external.invalid'})).http,403);
 const args={mutation_key:'runtime-create-1',kind:'Task',title:'synthetic task'};const a=await call('create',args);assert.equal(a.status,'ok',JSON.stringify(a));const b=await call('create',args);assert.equal(b.replayed,true);assert.equal(a.record.id,b.record.id);const r=await Promise.all(['A','B'].map(title=>call('update',{id:a.record.id,expected_revision:1,title,mutation_key:'runtime-update-'+title})));assert.equal(r.filter(x=>x.status==='ok').length,1);assert.equal(r.find(x=>x.status==='error').error.code,'REVISION_CONFLICT');const h=await call('history',{id:a.record.id});assert.equal(h.items.length,2);assert.equal(h.items[0].revision,2);const log=await call('audit',{target_id:a.record.id});assert.ok(log.items.some(x=>x.outcome==='replayed'));assert.deepEqual(await telegram(),before);
 await verifyTaskContext(call, a.record.id);
 assert.deepEqual(await telegram(), before);
 const list=await (await mf.dispatchFetch('https://local.invalid/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'synthetic-owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})})).json();assert.deepEqual(new Set(list.result.tools.map(x=>x.name)),new Set(['runtime_probe','telegram_transport_probe','batch_probe','ping','echo','get_test_messages','runtime_info','telegram_status','telegram_capabilities','mtproto_probe','telegram_query','telegram_attachment','telegram_media_probe','telegram_recover_coordinator']));
 const disabled=await (await mf.dispatchFetch('https://local.invalid/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'synthetic-owner'},body:JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'lifeos_status',arguments:{}}})})).json();assert.equal(disabled.result.isError,true);assert.equal(disabled.result.structuredContent.error.code,'NOT_CONFIGURED');
 console.log('LifeOS workerd/D1 acceptance: PASS (synthetic only); Telegram data preserved; Telegram coordinator recovery listed.');
}finally{await mf.dispose()}

async function verifyTaskContext(call, parentId) {
  const child = await call('create', {
    mutation_key: 'runtime-context-child',
    kind: 'Task',
    title: 'Child',
    data: { parent_id: parentId },
  });
  assert.equal(child.status, 'ok', child.error?.code);
  const scope = { kind: 'Task', full: true };
  const filter = { ...scope, task_context_id: child.record.id, limit: 1 };
  const first = await call('list', filter);
  assert.equal(first.status, 'ok', first.error?.code);
  assert.equal(first.items.length, 1);
  assert.ok(first.next_cursor);
  const second = await call('list', { ...filter, cursor: first.next_cursor });
  assert.equal(second.status, 'ok', second.error?.code);
  assert.equal(second.next_cursor, null);
  const expected = [parentId, child.record.id].sort();
  assert.deepEqual([...first.items, ...second.items].map((row) => row.id), expected);

  const family = await call('list', { ...scope, task_context_id: parentId });
  assert.deepEqual(family.items.map((row) => row.id), expected);
  const inbox = await call('list', { ...scope, exact_task_scope: true });
  assert.deepEqual(inbox.items.map((row) => row.id), expected);
  const denied = await call('list', filter, { 'oai-authenticated-user-id': 'other' });
  assert.equal(denied.http, 401);
  assert.equal(denied.items, undefined);

  const archived = await call('archive', {
    id: child.record.id,
    expected_revision: child.record.revision,
    mutation_key: 'runtime-context-archive',
  });
  assert.equal(archived.status, 'ok', archived.error?.code);
  assert.deepEqual((await call('list', filter)).items, []);
}
