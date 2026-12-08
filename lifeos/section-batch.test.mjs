import { test } from 'node:test';
import assert from 'node:assert/strict';
import {sortSections,planSectionMove,nextSectionPosition,sectionBatchPlan} from './ui/features/task-sections/section-order.mjs';
import {createSectionBatchJournal} from './ui/features/task-sections/section-batch.mjs';

const section=(id,position,title=id)=>({id,title,revision:1,data:{position}});
const moved=(sections,plan)=>sortSections(sections.map(record=>({...record,data:{...record.data,position:plan.find(step=>step.record.id===record.id)?.position??record.data.position}}))).map(record=>record.id);
test('equal, missing and saturated section ranks still produce the requested stable order',()=>{
 for(const sections of [[section('a',0),section('b',0),section('c',0)],[section('a'),section('b'),section('c')],[section('a',999998),section('b',999999),section('c',1000000)]]){
  const plan=planSectionMove(sections,'c',-1);
  assert.deepEqual(moved(sections,plan),['a','c','b']);
  assert.ok(plan.every(step=>Number.isInteger(step.position)&&step.position>=0&&step.position<=1000000));
 }
 assert.equal(nextSectionPosition([section('a',1000000)]),1000000);
 assert.deepEqual(planSectionMove([section('a',1)],'a',-1),[]);
});
test('section conversion refuses partial input and duplicate names',()=>{
 const options={title:'Old',tasks:[{id:'a',revision:1,data:{section:'Old'}}],scope:{scope_type:'global'},sections:[]};
 assert.throws(()=>sectionBatchPlan('convert',options,{taskPartial:true}),/Load all/);
 assert.throws(()=>sectionBatchPlan('convert',{...options,sections:[section('a',0,'Old'),section('b',1,'Old')]},{}),/Multiple/);
});
test('conversion retains the exact request after a lost create or task update receipt',async()=>{
 const requests=[],notices=[];let snapshot,keys=0;
 const journal=createSectionBatchJournal({makeKey:()=>String(++keys),publish:value=>{snapshot=value},refresh:async()=>{},onNotice:value=>notices.push(value),send:async(op,args)=>{
  requests.push(JSON.parse(JSON.stringify({op,args})));
  if(requests.length===1||requests.length===3)throw Object.assign(Error('lost receipt'),{code:'NETWORK_UNKNOWN'});
  return {record:{id:op==='create'?'new-section':args.id}};
 }});
 const options={title:'Old',tasks:[{id:'a',revision:1,data:{section:'Old'}},{id:'b',revision:2,data:{section:'Old'}},{id:'c',revision:3,data:{section:'Other'}}],scope:{scope_type:'global'},sections:[]};
 assert.equal(await journal.change('convert',options,{}),false);
 assert.equal(snapshot.index,0);
 assert.equal(await journal.change('convert',options,{}),false);
 assert.equal(await journal.retry(),false);
 assert.equal(snapshot.index,1);
 assert.equal(await journal.retry(),true);
 assert.equal(snapshot,null);
 assert.deepEqual(requests[0],requests[1]);
 assert.deepEqual(requests[2],requests[3]);
 assert.equal(requests[2].args.data.section_id,'new-section');
 assert.equal(requests[4].args.id,'b');
 assert.equal(notices.at(-1),'Section saved');
});
test('definite failure reports confirmed writes and does not repeat completed steps',async()=>{
 let snapshot,keys=0;const requests=[],notices=[];
 const journal=createSectionBatchJournal({makeKey:()=>String(++keys),publish:value=>{snapshot=value},refresh:async()=>{},onNotice:value=>notices.push(value),send:async(op,args)=>{
  requests.push(args);if(requests.length===2)throw Object.assign(Error('stale'),{code:'REVISION_CONFLICT'});
 }});
 const sections=[section('a',0),section('b',0),section('c',0)];
 assert.equal(await journal.change('move',{record:sections[2],sections,direction:-1},{}),false);
 assert.equal(snapshot,null);
 assert.match(notices.at(-1),/1 section writes saved before failure/);
 assert.equal(await journal.retry(),false);
 assert.equal(requests.length,2);
});
