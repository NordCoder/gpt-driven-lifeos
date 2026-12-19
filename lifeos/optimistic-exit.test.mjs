import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completionTargets, visibleWorkspace, visiblePhases } from './ui/features/task-mutations/optimistic-exit.mjs';
import { mergeConfirmedRecords } from './ui/app/model/record-cache.mjs';
import { archiveKinds } from './ui/pages/archive/archive-model.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';

const root={id:'root',kind:'Task',revision:1,data:{status:'todo'}};
const child={id:'child',kind:'Task',revision:1,data:{parent_id:'root',status:'todo'}};
const completed={id:'done',kind:'Task',revision:2,data:{parent_id:'root',status:'done'}};
test('loaded completion tree exits together without changing source records',()=>{
 const rows=[root,child,completed];
 const targets=completionTargets(root,rows);
 assert.deepEqual(targets.map(r=>r.id),['root','child']);
 const exits=new Map(targets.map(r=>[r.id,{revision:r.revision,phase:'leaving',animation:'leaving'}]));
 const workspace={records:{Task:rows},dashboard:{blocks:[{block:{},result:{items:rows}}]}};
 assert.deepEqual(visibleWorkspace(workspace,exits).records.Task,rows);
 exits.forEach(e=>e.phase='hidden');
 assert.deepEqual(visibleWorkspace(workspace,exits).records.Task,[completed]);
 assert.deepEqual(visibleWorkspace(workspace,exits).dashboard.blocks[0].result.items,[completed]);
 assert.deepEqual(workspace.records.Task,rows);
 assert.equal(visibleWorkspace(workspace,new Map()),workspace);
 const newer={...root,revision:2};
 assert.deepEqual(visibleWorkspace({records:{Task:[newer]}},exits).records.Task,[newer]);
 assert.equal(visiblePhases([newer],exits).size,0);
 assert.deepEqual(visiblePhases(rows,exits),new Map([['root','leaving'],['child','leaving']]));
});
test('archive route only merges archived revisions and uses archived-only server query',async()=>{
 const archived={...root,revision:2,archived_at:'2026-12-08T12:00:00Z'};
 const restored={...root,revision:3,archived_at:null};
 assert.deepEqual(mergeConfirmedRecords({Task:[root]},[archived],'tasks').Task,[]);
 assert.deepEqual(mergeConfirmedRecords({Task:[]},[archived],'archive').Task,[archived]);
 assert.deepEqual(mergeConfirmedRecords({Task:[archived]},[restored],'archive').Task,[]);
 const section={id:'section',kind:'Section',revision:2,archived_at:'2026-12-08T12:00:00Z',data:{scope_type:'global'}};
 const calls=[];
 const result=await queryView('archive',{list:async args=>{calls.push(args);return {items:args.kind==='Section'?[section]:args.kind==='Task'?[archived]:[],partial:args.kind==='Section'};}});
 assert.deepEqual(calls,archiveKinds.map(kind=>({kind,archived_only:true})));
 assert.deepEqual(result.records,Object.fromEntries(archiveKinds.map(kind=>[kind,kind==='Task'?[archived]:kind==='Section'?[section]:[]])));
 assert.deepEqual(result.partial,Object.fromEntries(archiveKinds.map(kind=>[kind,kind==='Section'])));
 assert.deepEqual(mergeConfirmedRecords(result.records,[{...section,revision:3,archived_at:null}],'archive').Section,[]);
});

test('loaded completion order includes nested open children exactly once, even through a cycle', () => {
  const branch = { ...child, id: 'branch', data: { parent_id: 'done' } };
  const sibling = { ...child, id: 'sibling' };
  const chain = Array.from({ length: 15_000 }, (_, i) => ({
    ...child,
    id: 'nested' + i,
    data: { parent_id: i ? 'nested' + (i - 1) : 'child' },
  }));
  const circularRoot = { ...root, data: { parent_id: chain.at(-1).id } };
  const rows = [circularRoot, child, completed, branch, sibling, ...chain];
  const result = completionTargets(circularRoot, rows);
  assert.deepEqual(result, [circularRoot, child, ...chain, branch, sibling]);
});
