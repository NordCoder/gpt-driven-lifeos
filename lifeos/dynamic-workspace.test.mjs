import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError, audit } from './test-fixture.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';
import { chooseHomePage, queryDashboard, resolveSource, mergeDashboard } from './ui/features/dynamic-workspace/query-dashboard.mjs';
import { blockRows, chartPoints, columnValue, aggregateLabel, formattedValue } from './ui/features/dynamic-workspace/block-model.mjs';
import { validateData } from './schema.mjs';

const id = (character) => 'los_' + character.repeat(32);
const page = (layout, data = {}) => ({kind:'WorkspacePage',id:id('a'),revision:1,title:'Page',data:{layout,...data}});
const listBlock = (key, source = {kind:'Task'}) => ({key,title:key,type:'list',source});
const record = (key, data = {}) => ({id:id(key),title:key,kind:'Task',revision:1,data});
const result = (items, partial = false) => ({items,partial});

test('one page can be chosen for home; conflict and incomplete discovery fail closed', () => {
  const a = page([], {show_on_home:true});
  const b = {...a,id:id('b')};
  assert.equal(chooseHomePage([a], false).page, a);
  assert.equal(chooseHomePage([a,b], false).page, null);
  assert.equal(chooseHomePage([a,b], false).conflict, true);
  assert.equal(chooseHomePage([a], true).page, null);
  assert.equal(chooseHomePage([{...a,archived_at:'date'}],false).page,null);
});

test('read-only dashboard deduplicates equal sources and isolates failed or partial reads', async () => {
  const calls = [];
  const layout = [listBlock('one'),listBlock('two'),listBlock('other',{kind:'Event'}),{key:'text',type:'text',title:'Note',text:'<script>x</script>'}];
  const snapshot = await queryDashboard(page(layout), {list:async (source)=>{
    calls.push(source);
    if(source.kind==='Event') throw Object.assign(Error(),{code:'NETWORK_UNKNOWN'});
    return result([record('b')],true);
  }});
  assert.deepEqual(calls,[{kind:'Task'},{kind:'Event'}]);
  assert.equal(snapshot.blocks[0].result.partial,true);
  assert.equal(snapshot.blocks[1].result.items[0].id,id('b'));
  assert.equal(snapshot.blocks[2].result.error,'NETWORK_UNKNOWN');
  assert.deepEqual(snapshot.blocks[3].result.items,[]);
  await assert.rejects(queryDashboard(page([listBlock('bad',{kind:'UnknownKind'})]),{list:async()=>result([])}));
  await assert.rejects(queryDashboard({...page([]),archived_at:'date'}),{code:'PAGE_UNAVAILABLE'});
});

test('plan scope resolves exact local date and never picks between duplicate plans', async () => {
  const calls=[];
  const now=new Date(2026,11,7,12);
  await resolveSource({kind:'Task',plan_scope:'weekly'},async (source)=>{
    calls.push(source);
    return result(source.kind==='WeeklyPlan'?[{id:id('a')}]:[record('b')]);
  },now);
  assert.deepEqual(calls,[{kind:'WeeklyPlan',plan_date:'2026-12-07'},{kind:'Task',plan_id:id('a')}]);
  assert.equal((await resolveSource({kind:'Task',plan_scope:'daily'},async()=>result([]),now)).noPlan,true);
  await assert.rejects(resolveSource({kind:'Task',plan_scope:'daily'},async()=>result([{id:id('a')},{id:id('b')}]),now),{code:'AMBIGUOUS_PLAN'});
});

test('dynamic data applies filters, formulas, numeric aggregation and literal text', () => {
  const rows=[record('b',{points:75,max:100,status:'todo'}),record('c',{points:0,max:0,status:'done'})];
  const block={filters:[{field:'data.status',op:'neq',value:'done'}],formulas:[{key:'ratio',label:'Ratio',op:'percent',left:'data.points',right:'data.max'}],group_by:'data.status',aggregation:'avg',value_field:'calc.ratio'};
  assert.deepEqual(blockRows(block,rows),[rows[0]]);
  assert.equal(columnValue(rows[0],{field:'calc.ratio'},block),75);
  assert.equal(columnValue(rows[1],{field:'calc.ratio'},block),null);
  assert.deepEqual(chartPoints(rows,block),[{label:'done',value:null},{label:'todo',value:75}]);
  assert.equal(formattedValue('<img src=x>',{},rows[0]),'<img src=x>');
  assert.equal(aggregateLabel(3,{value_field:'data.amount_minor'}),'3');
});

test('confirmed record patches retain revision safety and do not infer source membership', async () => {
  const row={...record('b'),project_id:id('c')};
  const snapshot=await queryDashboard(page([listBlock('tasks',{kind:'Task',project_id:id('c')})]),{list:async()=>result([row])});
  const patch=mergeDashboard(snapshot,[{...row,revision:2,data:{status:'done'}},record('d')]);
  assert.equal(patch.blocks[0].result.items.length,1);
  assert.equal(patch.blocks[0].result.items[0].data.status,'done');
  assert.equal(mergeDashboard(patch,[row]).blocks[0].result.items[0].revision,2);
  assert.equal(mergeDashboard(patch,[{...row,revision:3,project_id:id('d')}]).blocks[0].result.items.length,0);
});

test('page route and custom home load the existing persisted layout', async () => {
  const a=page([{key:'hello',title:'Hello',type:'text',text:'one'}],{show_on_home:true});
  const list=async({kind})=>result(kind==='WorkspacePage'?[a]:[]);
  const request=async(op,args)=>{assert.equal(op,'get');assert.equal(args.id,a.id);return {record:a}};
  const route=await queryView('page:'+a.id,{list,request});
  assert.equal(route.dashboard.blocks[0].block.text,'one');
  const home=await queryView('home',{list,request});
  assert.equal(home.dashboard.page.id,a.id);
});

test('page layout is persisted through Core, flags validated, updates revision-checked', async () => {
  const f=fixture();
  const layout=[{key:'note',type:'text',title:'Note',text:'initial'}];
  const created=await f.call('create',{kind:'WorkspacePage',title:'Dashboard',data:{layout,favorite:true,show_on_home:true},mutation_key:f.mutation()});
  assert.equal(created.status,'ok',JSON.stringify(created));
  assert.equal(audit(f,created).operation,'create');
  const args={id:created.record.id,expected_revision:created.record.revision,mutation_key:f.mutation(),data:{layout:[{...layout[0],text:'changed'}]}};
  const updated=await f.call('update',args);
  assert.equal(updated.status,'ok',JSON.stringify(updated));
  assert.equal(updated.record.data.layout[0].text,'changed');
  assert.equal(updated.record.data.show_on_home,true);
  expectError(await f.call('update',{...args,mutation_key:f.mutation()}),'REVISION_CONFLICT');
  assert.throws(()=>validateData('WorkspacePage',{layout,show_on_home:'yes'}));
  assert.throws(()=>validateData('WorkspacePage',{layout:[{...layout[0],script:'alert(1)'}]}));
});
