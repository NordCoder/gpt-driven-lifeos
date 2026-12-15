import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMutationMarkers} from './ui/shared/api/mutation-markers.mjs';
import {api,isUnknownOutcome} from './ui/shared/api/client.mjs';
import {draftCache,getDraftKey,clearTaskDraft,closedTaskDrafts,shelveTask} from './ui/features/task-editor/model/draft-store.mjs';
import {fixture,expectError,count} from './test-fixture.mjs';
import {callLifeOSTool} from './mcp.mjs';

const id='los_'+'a'.repeat(32);
function storageFixture(){
 const values=new Map();
 return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
test('interrupted mutation markers contain no form contents and retain independent identities across reload',()=>{
 const storage=storageFixture();
 const first=createMutationMarkers(storage);
 const a={mutation_key:'stage5_a',id,title:'private title',data:{body:'private body'}};
 const b={mutation_key:'stage5_b',kind:'Task',title:'private creation'};
 assert.deepEqual(first.begin('update',a),{key:'stage5_a',prior:false});
 assert.deepEqual(first.begin('create',b),{key:'stage5_b',prior:false});
 assert.equal(first.begin('list',b),null);
 assert.equal(first.begin('create',{mutation_key:'unsafe key'}),null);
 const raw=[...storage.values.values()].join('');
 assert.ok(!raw.includes('private'));
 assert.ok(!raw.includes('title'));
 assert.ok(!raw.includes('body'));
 const reloaded=createMutationMarkers(storage);
 assert.deepEqual(reloaded.list().map(x=>x.key),['stage5_a','stage5_b']);
 assert.equal(reloaded.begin('update',a).prior,true);
 reloaded.settle('stage5_a');
 assert.deepEqual(createMutationMarkers(storage).list().map(x=>x.key),['stage5_b']);
 reloaded.settle('stage5_b');
 assert.equal(storage.values.size,0);
});
test('blocked storage does not prevent in-memory mutation identity tracking',()=>{
 const storage={getItem(){throw Error()},setItem(){throw Error()},removeItem(){throw Error()}};
 const markers=createMutationMarkers(storage);
 assert.equal(markers.begin('archive',{id,mutation_key:'stage5_blocked'}).prior,false);
 assert.equal(markers.begin('archive',{id,mutation_key:'stage5_blocked'}).prior,true);
 markers.settle('stage5_blocked');
 assert.equal(markers.list().length,0);
});
test('lost receipt followed by authorization failure stays unknown; fresh auth rejection is definite',async t=>{
 const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original});
 const args={id,expected_revision:1,mutation_key:'stage5_auth_lost',title:'Synthetic'};
 const calls=[];
 globalThis.fetch=async (_url,options)=>{calls.push(JSON.parse(options.body));throw Error('lost receipt')};
 await assert.rejects(api('update',args),isUnknownOutcome);
 globalThis.fetch=async (_url,options)=>{calls.push(JSON.parse(options.body));return new Response('Unauthorized',{status:401})};
 await assert.rejects(api('update',args),{code:'OUTCOME_UNKNOWN'});
 await assert.rejects(api('update',{...args,mutation_key:'stage5_fresh_auth'}),{code:'AUTH_REQUIRED'});
 globalThis.fetch=async (_url,options)=>{calls.push(JSON.parse(options.body));return Response.json({status:'ok',record:{id,revision:2},replayed:true})};
 const replay=await api('update',args);
 assert.equal(replay.record.revision,2);
 assert.deepEqual([calls[0],calls[1],calls[3]],[args,args,args]);
});
test('malformed success response and non-success HTTP cannot confirm a write',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original});
 const args={kind:'Task',title:'Synthetic',data:{},mutation_key:'stage5_missing_receipt'};
 globalThis.fetch=async()=>Response.json({status:'ok'});
 await assert.rejects(api('create',args),isUnknownOutcome);
 globalThis.fetch=async()=>Response.json({status:'ok',record:{id}},{status:503});
 await assert.rejects(api('create',args),isUnknownOutcome);
 globalThis.fetch=async()=>Response.json({status:'ok',record:{id}});
 assert.equal((await api('create',args)).record.id,id);
});
test('task draft from old revision cannot silently replace a newer remote revision',()=>{
 const old={id,revision:1},newer={id,revision:2};
 draftCache.set(getDraftKey(old,{}),{title:'old draft'});
 assert.notEqual(getDraftKey(old,{}),getDraftKey(newer,{}));
 assert.equal(draftCache.get(getDraftKey(newer,{})),undefined);
 assert.equal(draftCache.get(getDraftKey(old,{})).title,'old draft');
 clearTaskDraft(newer,{});
 assert.equal(draftCache.get(getDraftKey(old,{})),undefined);
});
test('MCP create, web edit and MCP archive/restore share the exact same record and CAS revision',async()=>{
 const f=fixture();
 const mcp=(op,args)=>callLifeOSTool('lifeos_'+op,{name:'lifeos_'+op,arguments:args},f.req('status'),f.env);
 const created=await mcp('create',{kind:'Project',title:'Synthetic project',mutation_key:f.mutation()});
 assert.equal(created.status,'ok',JSON.stringify(created));
 const {record}=created;
 const updated=await f.call('update',{id:record.id,expected_revision:record.revision,title:'Web edited',mutation_key:f.mutation()});
 assert.equal(updated.status,'ok',JSON.stringify(updated));
 assert.deepEqual((await mcp('get',{id:record.id})).record,updated.record);
 expectError(await mcp('update',{id:record.id,expected_revision:record.revision,title:'Stale',mutation_key:f.mutation()}),'REVISION_CONFLICT');
 const archived=await mcp('archive',{id:record.id,expected_revision:updated.record.revision,mutation_key:f.mutation()});
 assert.ok(archived.record.archived_at);
 assert.deepEqual((await f.call('get',{id:record.id})).record,archived.record);
 const restored=await mcp('restore',{id:record.id,expected_revision:archived.record.revision,mutation_key:f.mutation()});
 assert.equal(restored.record.archived_at,null);
 assert.equal(restored.record.revision,record.revision+3);
 assert.deepEqual((await f.call('get',{id:record.id})).record,restored.record);
 assert.equal(count(f,'lifeos_changes'),4);
});

test('closed task drafts are explicit, independent and retain their original scope and files',()=>{
 const defaults={area_id:'area',project_id:'project',data:{section_id:'section'},inlineScope:'project:task'};
 const file=new File(['synthetic'],'fixture.txt');
 const first={title:'One',description:'',files:[file]};
 const second={title:'',description:'Description only'};
 try {
  shelveTask(defaults,{title:'  ',description:''});
  assert.equal(closedTaskDrafts.size,0);
  shelveTask(defaults,first);
  shelveTask(defaults,second);
  assert.equal(closedTaskDrafts.size,2);
  assert.equal(draftCache.get(getDraftKey(null,defaults)),undefined);
  const [a,b]=[...closedTaskDrafts.values()];
  assert.equal(a.snapshot.files[0],file);
  assert.deepEqual(a.defaults,{area_id:'area',project_id:'project',data:{section_id:'section'}});
  shelveTask({...a.defaults,draftId:a.id},{...first,title:'Revised'});
  assert.equal(closedTaskDrafts.size,2);
  assert.equal(closedTaskDrafts.get(a.id).snapshot.title,'Revised');
  clearTaskDraft(null,{...a.defaults,draftId:a.id});
  assert.deepEqual([...closedTaskDrafts.values()],[b]);
  shelveTask({...b.defaults,draftId:b.id},{title:'',description:''});
  assert.equal(closedTaskDrafts.size,0);
 } finally {
  closedTaskDrafts.clear();
 }
});
