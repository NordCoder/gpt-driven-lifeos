import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError } from './test-fixture.mjs';
import { archiveKinds, queryArchive } from './ui/pages/archive/archive-model.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';
import { mergeConfirmedRecords, mergeSelectedRecords } from './ui/app/model/record-cache.mjs';
import { checkedFields, addField, changeFieldType, collectionRows } from './ui/pages/collections/collection-model.mjs';
import { formulaInUse, nextFormula } from './ui/features/dynamic-workspace/formula-model.mjs';
import { queryDashboard } from './ui/features/dynamic-workspace/query-dashboard.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';
import { readOnlyRecordKinds, recordKindByView } from './ui/shared/config/record-kinds.mjs';
import { KINDS } from './schema.mjs';

const result = (items, partial = false) => ({items,partial});
const id = c => 'los_' + c.repeat(32);
test('archive includes all user record kinds, isolates source failures and excludes provider writes', async () => {
  const calls = [];
  const snapshot = await queryArchive(async args => {
    calls.push(args);
    if (args.kind === 'Collection') throw Object.assign(Error(), {code:'OFFLINE'});
    return result([{id:args.kind,kind:args.kind,archived_at:'date',revision:2}], args.kind === 'Task');
  });
  assert.equal(calls.length,archiveKinds.length);
  assert.ok(calls.every(args=>args.archived_only && KINDS.includes(args.kind)));
  assert.ok(archiveKinds.every(kind=>!readOnlyRecordKinds.has(kind)));
  assert.equal(snapshot.archiveErrors.Collection,'OFFLINE');
  assert.equal(snapshot.partial.Task,true);
  assert.equal(snapshot.records.Area[0].id,'Area');
  const area = snapshot.records.Area[0];
  assert.deepEqual(mergeConfirmedRecords(snapshot.records,[{...area,archived_at:null,revision:3}],'archive').Area,[]);
});

test('schema builder preserves stable keys and rejects destructive schema changes', () => {
  const original = [{key:'score',label:'Score',type:'number'}, {key:'state',label:'State',type:'select',options:['Open']}];
  const next = [{...original[0],label:'Points'}, {...original[1],options:['Open','Closed']}];
  const withNew = addField(next);
  assert.equal(withNew[2].key,'field_1');
  assert.deepEqual(checkedFields(JSON.stringify(withNew),original),withNew);
  assert.throws(()=>checkedFields(JSON.stringify([next[0]]),original), error=>error.lifeosCode==='SCHEMA_CONFLICT');
  assert.throws(()=>checkedFields(JSON.stringify([{...next[0],type:'text'},next[1]]),original), error=>error.lifeosCode==='SCHEMA_CONFLICT');
  assert.throws(()=>checkedFields(JSON.stringify([next[0],{...next[1],options:['Closed']}]),original),error=>error.lifeosCode==='SCHEMA_CONFLICT');
  assert.throws(()=>checkedFields(JSON.stringify([next[0],next[0]])));
  assert.deepEqual(checkedFields('[]'),[]);
  assert.deepEqual(changeFieldType(withNew[2],'multi_select',KINDS).options,['Option 1']);
  assert.equal(changeFieldType(withNew[2],'relation',KINDS).target,'Task');
});

test('collection sorting is display-only, stable for duplicates, missing last in both directions', () => {
  const rows = [
    {id:'c',title:'Same',data:{score:10}},
    {id:'b',title:'Same',data:{score:10}},
    {id:'a',title:'Second',data:{score:2}},
    {id:'d',title:'Missing',data:{}},
    {id:'e',title:'Archived',archived_at:'date',data:{score:99}},
  ];
  assert.deepEqual(collectionRows(rows,'','score',false).map(row=>row.id),['a','b','c','d']);
  assert.deepEqual(collectionRows(rows,'','score',true).map(row=>row.id),['b','c','a','d']);
  assert.deepEqual(collectionRows(rows,'same','score',false).map(row=>row.id),['b','c']);
  assert.deepEqual(rows.map(row=>row.id),['c','b','a','d','e']);
});

test('archiving and restoring a collection or area never mutates its members', async () => {
  const f=fixture();
  const area=await f.create('Area','Study');
  const collection=await f.create('Collection','Table',{fields:[{key:'score',label:'Score',type:'number'}]},{area_id:area.id});
  const row=await f.create('CollectionRecord','Row',{score:5},{collection_id:collection.id});
  const project=await f.create('Project','Project',{}, {area_id:area.id});
  const task=await f.create('Task','Task',{}, {area_id:area.id,project_id:project.id});
  const archive=await f.call('archive',{id:collection.id,expected_revision:collection.revision,mutation_key:f.mutation()});
  assert.equal(archive.status,'ok',JSON.stringify(archive));
  assert.deepEqual((await f.call('get',{id:row.id})).record,row);
  const restored=await f.call('restore',{id:collection.id,expected_revision:archive.record.revision,mutation_key:f.mutation()});
  assert.equal(restored.status,'ok',JSON.stringify(restored));
  assert.deepEqual(restored.record.data,collection.data);
  assert.deepEqual((await f.call('get',{id:row.id})).record,row);
  const archivedArea=await f.call('archive',{id:area.id,expected_revision:area.revision,mutation_key:f.mutation()});
  assert.equal(archivedArea.status,'ok',JSON.stringify(archivedArea));
  assert.deepEqual((await f.call('get',{id:task.id})).record,task);
  assert.deepEqual((await f.call('get',{id:project.id})).record,project);
});

test('subject read failure is isolated from other expanded subjects and native area tasks', async () => {
  const snapshot=await queryView('area:study',{
    request:async()=>({record:{id:'study',kind:'Area',data:{area_view:'study'}}}),
    expandedSubjects:()=>new Set(['a','b']),
    list:async args=>{
      if(args.kind==='Collection')return result([{id:'c',title:'Предметы',area_id:'study'}]);
      if(args.kind==='CollectionRecord')return result([{id:'a'},{id:'b'}]);
      if(args.subject_id==='a')throw Object.assign(Error(),{code:'OFFLINE'});
      if(args.subject_id==='b')return result([{id:args.kind+'-b',kind:args.kind,data:{subject_id:'b'}}]);
      return result([{id:'native',kind:'Task',area_id:'study',data:{}}]);
    },
  });
  assert.equal(snapshot.subjectErrors.a,'OFFLINE');
  assert.equal(snapshot.subjectErrors.b,undefined);
  assert.deepEqual(snapshot.records.Task.map(row=>row.id),['native','Task-b']);
  assert.equal(snapshot.records.JournalEntry[0].id,'JournalEntry-b');
  assert.equal(snapshot.areaIssue,'');
});

test('archived dashboard source is an isolated error, references are fetched once', async () => {
  const source={kind:'CollectionRecord',collection_id:id('c')};
  const page={kind:'WorkspacePage',title:'Page',data:{layout:[
    {key:'first',type:'table',title:'First',source},
    {key:'second',type:'list',title:'Second',source},
    {key:'healthy',type:'list',title:'Healthy',source:{kind:'Task'}}
  ]}};
  let reads=0;
  const snapshot=await queryDashboard(page,{
    request:async()=>{reads++;return {record:{id:id('c'),kind:'Collection',archived_at:'date'}}},
    list:async args=>{assert.equal(args.kind,'Task');return result([{id:'task'}])},
  });
  assert.equal(reads,1);
  assert.equal(snapshot.blocks[0].result.error,'SOURCE_UNAVAILABLE');
  assert.equal(snapshot.blocks[1].result.error,'SOURCE_UNAVAILABLE');
  assert.deepEqual(snapshot.blocks[2].result.items,[{id:'task'}]);
});

test('formulas cannot be silently removed while referenced, and new keys are unique', () => {
  const first=nextFormula([]);
  assert.notEqual(nextFormula([first]).key,first.key);
  assert.equal(formulaInUse({columns:[{field:'calc.'+first.key}]},first.key),true);
  assert.equal(formulaInUse({sort:{field:'calc.'+first.key}},first.key),true);
  assert.equal(formulaInUse({filters:[]},first.key),false);
});

test('additional personal records are reachable and use local date defaults',()=>{
  const now=new Date(2026,11,8,12);
  for(const [active,kind] of [['metrics','Metric'],['routines','Routine'],['daily-plans','DailyPlan'],['weekly-plans','WeeklyPlan'],['reviews','Review'],['decisions','Decision']]){
    assert.equal(recordKindByView[active],kind);
    const resolved=resolveEditorContext({active,now});
    assert.equal(resolved.kind,kind);
    if(['Metric','DailyPlan','Decision'].includes(kind))assert.equal(resolved.defaults.data.date,'2026-12-08');
    if(kind==='WeeklyPlan')assert.equal(resolved.defaults.data.week_start,'2026-12-07');
    if(kind==='Review')assert.equal(resolved.defaults.data.period_start,'2026-12-08');
  }
  assert.ok(readOnlyRecordKinds.has('AutomationRun'));
});

test('confirmed selected record updates use new revisions before refresh',()=>{
  const selected={id:'table',kind:'Collection',revision:2,data:{fields:[]}};
  const state={collection:selected};
  const next={...selected,revision:3,title:'Renamed'};
  assert.deepEqual(mergeSelectedRecords(state,[next]),{collection:next});
  assert.deepEqual(mergeSelectedRecords(state,[{...selected,revision:1}]),{});
  assert.deepEqual(mergeSelectedRecords(state,[{...next,id:'other'}]),{});
});
