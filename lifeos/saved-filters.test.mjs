import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFilter, sanitizeSavedFilters, filterNameError, filterIsActive, filterSettingsEqual, updateSavedFilterCriteria } from './ui/features/task-filters/saved-filters.mjs';
import { filterTasks } from './ui/features/task-filters/filter-model.mjs';

test('saved filters validate preferences and combine status, date, label and priority', () => {
  const settings = normalizeFilter({ mode: 'today', status: 'WAITING', label: 'study', priority: 'high' });
  const filters = sanitizeSavedFilters([{ id: 'one', name: ' Today study ', settings, favorite: true }, null]);
  assert.equal(filters.length, 1);
  assert.equal(filters[0].name, 'Today study');
  assert.equal(filters[0].settings.status, 'waiting');
  const task = { id: 'a', data: { status: 'waiting', labels: 'study', priority: 'high', due_date: '2026-12-08' } };
  assert.deepEqual(filterTasks([task], { ...settings, today: '2026-12-08' }), [task]);
  assert.deepEqual(filterTasks([task], { ...settings, priority: 'low', today: '2026-12-08' }), []);
});

test('date criteria distinguish deadline, scheduled, overdue and undated with exact label matching',()=>{
 const today='2027-01-10',task=(id,data,project_id=null)=>({id,title:id,project_id,data});
 const a=task('due',{due_date:today,labels:'work, tag',priority:'high',status:'doing'});
 const b=task('planned',{scheduled_at:new Date(2027,0,10,12).toISOString(),labels:'workshop',status:'doing'});
 const c=task('late',{due_date:'2027-01-09',labels:'work',status:'doing'});
 const d=task('none',{status:'todo'});
 const rows=[a,b,c,d],ids=(settings)=>filterTasks(rows,{today,...settings}).map(row=>row.id);
 assert.deepEqual(ids({mode:'today'}),['due','planned']);
 assert.deepEqual(ids({mode:'deadline'}),['due','late']);
 assert.deepEqual(ids({mode:'scheduled'}),['planned']);
 assert.deepEqual(ids({mode:'overdue'}),['late']);
 assert.deepEqual(ids({mode:'undated'}),['none']);
 assert.deepEqual(ids({label:'work',status:'doing',priority:'high'}),['due']);
 assert.deepEqual(ids({label:'work',status:'doing',mode:'overdue'}),['late']);
});
test('explicit cancelled filter makes active cancelled tasks recoverable without exposing archived tasks',()=>{
 const a={id:'a',data:{status:'cancelled'}},b={id:'b',data:{status:'CANCELLED'},archived_at:'now'},c={id:'c',data:{status:'todo'}},d={id:'d',data:{status:'done'}};
 assert.deepEqual(filterTasks([a,b,c,d],{}),[c]);
 assert.deepEqual(filterTasks([a,b,c,d],{status:'cancelled'}),[a]);
});
test('saved text criteria match Unicode and description; unavailable relations never broaden',()=>{
 const project='los_'+'a'.repeat(32),missing='los_'+'b'.repeat(32);
 const a={id:'a',title:'Привет',project_id:project,data:{description:'Документация <text>',labels:'study'}};
 const b={id:'b',title:'Other',data:{description:'something',labels:'studying'}};
 const settings=normalizeFilter({query:' ДОКУМЕНТАЦИЯ ',project,label:'study'});
 assert.deepEqual(filterTasks([a,b],settings),[a]);
 assert.deepEqual(filterTasks([a,b],{...settings,project:missing}),[]);
 assert.deepEqual(filterTasks([a,b],{...settings,label:'missing'}),[]);
 assert.equal(filterIsActive(settings),true);
 assert.equal(filterIsActive(normalizeFilter(null)),false);
 const restored=sanitizeSavedFilters([{id:'filter',name:'Read',settings}])[0];
 assert.deepEqual(restored.settings,settings);
});
test('saved filter names reject blanks and case-insensitive duplicates but permit unchanged names',()=>{
 const filters=[{id:'one',name:'Study'},{id:'two',name:'Work'}];
 assert.equal(filterNameError(filters,'Study','one'),'');
 assert.ok(filterNameError(filters,' study ','two'));
 assert.ok(filterNameError(filters,' '));
 assert.ok(filterNameError(filters,'x'.repeat(81)));
 assert.equal(filterNameError(filters,'New','two'),'');
});

test('updating saved criteria retains identity, name, pin and unrelated entries', () => {
  const original = { id: 'one', name: 'Study', favorite: true, settings: normalizeFilter({ query: 'old' }) };
  const unrelated = { id: 'two', name: 'Work', favorite: false, settings: normalizeFilter({}) };
  const filters = [original, unrelated];
  const next = updateSavedFilterCriteria(filters, 'one', { query: ' new ', sort: 'deadline' });
  assert.equal(next[0].id, original.id);
  assert.equal(next[0].name, original.name);
  assert.equal(next[0].favorite, true);
  assert.equal(next[1], unrelated);
  assert.equal(original.settings.query, 'old');
  assert.equal(filterSettingsEqual(next[0].settings, { query: 'new', sort: 'deadline' }), true);
  assert.equal(filterSettingsEqual(next[0].settings, { query: 'new' }), false);
  assert.equal(filterIsActive({ sort: 'deadline' }), false);
  assert.equal(normalizeFilter({ sort: 'unsupported' }).sort, 'manual');
  assert.equal(sanitizeSavedFilters(next)[0].settings.sort, 'deadline');
});
