import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sectionMatchesTaskScope,sectionAfterScopeChange,taskSubjectCollections,inheritedActiveSection} from './ui/features/task-editor/model/task-scope.mjs';

test('section compatibility matches Core across all scope kinds',()=>{
  const scope={area_id:'a',project_id:'p',subject_id:'s'};
  const sections=[['global',null],['area','a'],['project','p'],['subject','s'],['area','other'],['project','other'],['subject','other']].map(([type,id],index)=>({id:String(index),data:{scope_type:type,scope_id:id}}));
  assert.deepEqual(sections.filter(item=>sectionMatchesTaskScope(item,scope)).map(item=>item.id),['0','1','2','3']);
  assert.equal(sectionAfterScopeChange('0',sections,{...scope,project_id:'other'}),'0');
  assert.equal(sectionAfterScopeChange('2',sections,{...scope,project_id:'other'}),'');
  assert.equal(sectionAfterScopeChange('missing',sections,scope),'');
  assert.equal(sectionMatchesTaskScope({...sections[0],archived_at:'now'},scope),false);
});

test('subject choices respect explicit study configuration and exclude ordinary collections',()=>{
  const catalog={Area:[{id:'a',data:{area_view:'study',subject_collection_id:'chosen'}},{id:'b',data:{area_view:'tasks'}}],Collection:[
    {id:'chosen',title:'Courses',area_id:'a'},
    {id:'legacy',title:'Предметы',area_id:'a'},
    {id:'not-study',title:'Предметы',area_id:'b'},
    {id:'ordinary',title:'Other'},
    {id:'old',title:'Предметы',archived_at:'now'},
  ]};
  assert.deepEqual(taskSubjectCollections(catalog).map(item=>item.id),['chosen']);
});

test('new child and repeat skip inactive historical section only with a complete catalog',()=>{
  const data={section_id:'old',section:'Legacy'};
  assert.deepEqual(inheritedActiveSection(data,[],true),{section_id:null,section:null});
  assert.deepEqual(inheritedActiveSection(data,[{id:'old',archived_at:'now'}],true),{section_id:null,section:null});
  assert.deepEqual(inheritedActiveSection(data,[],false),{});
  assert.deepEqual(inheritedActiveSection(data,[{id:'old'}],true),{});
  assert.deepEqual(inheritedActiveSection({section:'Legacy'},[],true),{});
});
