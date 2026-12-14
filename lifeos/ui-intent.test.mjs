import {test} from 'node:test';
import assert from 'node:assert/strict';
import {greeting,overviewTasks} from './ui/overview.mjs';
import {parseDateIntent,parseRepeatIntent,parseTaskIntent,nextRepeatDate} from './ui/task-intent.mjs';
import {pageCreation,resolveEditorContext} from './ui/features/record-editor/record-context.mjs';

test('Russian relative and numeric dates are parsed and removed from task title',()=>{
  const now=new Date(2026,11,6,12);
  const parse=value=>parseTaskIntent(value,now);
  assert.deepEqual(parse('Позвонить врачу завтра'),{title:'Позвонить врачу',due_date:'2026-12-07'});
  assert.deepEqual(parse('Сдать отчёт через 3 дня'),{title:'Сдать отчёт',due_date:'2026-12-09'});
  assert.deepEqual(parse('Оплатить счёт 31.12.2026'),{title:'Оплатить счёт',due_date:'2026-12-31'});
  assert.deepEqual(parse('Встреча 31.02.2026'),{title:'Встреча 31.02.2026'});
  assert.deepEqual(parse('Отчёт в понедельник'),{title:'Отчёт',due_date:'2026-12-07'});
});

test('Russian recurrence phrases are parsed and produce the next occurrence',()=>{
  const now=new Date(2026,11,6,12);
  const parse=value=>parseTaskIntent(value,now);
  const next=record=>nextRepeatDate(record,now);
  const daily=parse('Проверять почту каждый день');
  assert.equal(daily.repeat,'каждый день');
  assert.equal(daily.title,'Проверять почту');
  assert.equal(next({data:{repeat:daily.repeat,due_date:'2026-12-06'}}),'2026-12-07');
  const friday=parse('Подготовить сводку каждую пятницу');
  assert.equal(friday.repeat,'каждую пятницу');
  assert.equal(next({data:{repeat:friday.repeat,due_date:'2026-12-06'}}),'2026-12-11');
  assert.equal(next({data:{repeat:'каждый день',scheduled_at:'2026-12-08T12:00:00Z'}}),'2026-12-09');
  assert.equal(next({data:{repeat:'каждый день',due_date:'2026-11-01'}}),'2026-12-07');
  assert.equal(next({data:{repeat:'неизвестный повтор',due_date:'2026-12-06'}}),undefined);
});

test('task creation carries the active area, project and subject relation',()=>{
  const area=resolveEditorContext({kind:'Task',active:'area:area-1',selectedArea:{id:'area-1'}});
  assert.equal(area.defaults.area_id,'area-1');
  const project=resolveEditorContext({kind:'Task',active:'project:project-1',selectedProject:{id:'project-1'}});
  assert.equal(project.defaults.project_id,'project-1');
  const subject=resolveEditorContext({kind:'Task',active:'subject:subject-1',selectedSubject:{id:'subject-1'},selectedCollection:{area_id:'area-1'}});
  assert.deepEqual(subject.defaults.data,{subject_id:'subject-1'});
  assert.equal(subject.defaults.area_id,'area-1');
});

test('record context preserves caller defaults and infers dates and kinds',()=>{
  const now=new Date(2026,11,6,12);
  const task=resolveEditorContext({active:'today',now,defaults:{data:{scheduled_at:'2026-12-08T12:00:00Z'}}});
  assert.equal(task.kind,'Task');
  assert.equal(task.defaults.data.scheduled_at,'2026-12-08T12:00:00Z');
  const journal=resolveEditorContext({active:'journal',now});
  assert.equal(journal.kind,'JournalEntry');
  assert.equal(journal.defaults.data.date,'2026-12-06');
  assert.equal(resolveEditorContext({active:'collection:example'}).kind,'CollectionRecord');
});

test('generic task parsing uses the same ISO date rules as Quick Add',()=>{
  const now=new Date(2026,11,6,12);
  assert.deepEqual(parseTaskIntent('Оплатить 2026-12-07',now),{title:'Оплатить',due_date:'2026-12-07'});
  assert.deepEqual(parseTaskIntent('Оплатить 2026-13-07',now),{title:'Оплатить 2026-13-07'});
});

test('task editor recognizes only valid Russian dates without altering text',()=>{
  const now=new Date(2026,11,6,12);
  assert.deepEqual(parseDateIntent('Купить хлеб сегодня',now),{phrase:'сегодня',date:'2026-12-06'});
  assert.deepEqual(parseDateIntent('Позвонить в понедельник',now),{phrase:'в понедельник',date:'2026-12-07'});
  assert.equal(parseDateIntent('Встреча 31.02.2026',now),null);
});

test('recurrence is recognized independently of a one-off date',()=>{assert.equal(parseRepeatIntent('Позвонить каждую пятницу'),'каждую пятницу');assert.equal(parseRepeatIntent('Позвонить завтра'),null)});

test('overview selects today and overdue without completed or unrelated tasks',()=>{const task=(id,data)=>({id,data});const items=[task('old',{due_date:'2026-12-05'}),task('today',{due_date:'2026-12-06'}),task('later',{due_date:'2026-12-07'}),task('done',{due_date:'2026-12-01',status:'done'}),task('scheduled',{scheduled_at:'2026-12-06T12:00:00Z'})];const result=overviewTasks(items,'2026-12-06',value=>value?.slice(0,10));assert.deepEqual(result.overdue.map(x=>x.id),['old']);assert.deepEqual(result.due.map(x=>x.id),['today','scheduled'])});
test('greetings vary by local time and include several phrases per period',()=>{const at=(day,h)=>greeting(new Date(2026,11,day,h));assert.match(at(1,6),/morning|start|today/i);assert.match(at(1,13),/afternoon|progress|momentum|hello/i);assert.match(at(1,18),/evening|space|pace/i);assert.notEqual(at(1,6),at(2,6));assert.notEqual(at(1,6),at(1,23))});


test('creation inherits a compatible active scope without overriding explicit choices',()=>{
  const area={id:'area'};
  for (const kind of ['Project','Goal','Task','Collection','Expense','Income','JournalEntry','Event','WorkspacePage'])
    assert.equal(resolveEditorContext({kind,active:'area:area',selectedArea:area}).defaults.area_id,'area');
  const project={id:'project',area_id:'area'};
  assert.deepEqual(resolveEditorContext({kind:'Task',active:'project:project',selectedProject:project}).defaults,{project_id:'project',area_id:'area'});
  assert.deepEqual(resolveEditorContext({kind:'Task',active:'project:project',selectedProject:project,defaults:{project_id:null}}).defaults,{project_id:null});
  const subject={active:'subject:s',selectedSubject:{id:'s'},selectedCollection:{area_id:'area'}};
  assert.deepEqual(resolveEditorContext({...subject,kind:'Project'}).defaults,{area_id:'area'});
  assert.deepEqual(resolveEditorContext({...subject,kind:'Task',defaults:{preserveScope:true,area_id:'other'}}).defaults,{preserveScope:true,area_id:'other'});
  assert.equal(resolveEditorContext({kind:'Project',active:'goal:g',selectedGoal:{id:'g',area_id:'area'},defaults:{data:{goal_id:null}}}).defaults.data.goal_id,null);
});

test('creation never inherits a previously selected detail record from another route', () => {
  for (const [kind, active, selected] of [
    ['Task', 'project:new', {selectedProject:{id:'old',area_id:'old-area'}}],
    ['Task', 'area:new', {selectedArea:{id:'old'}}],
    ['Project', 'goal:new', {selectedGoal:{id:'old',area_id:'old-area'}}],
    ['Task', 'subject:new', {selectedSubject:{id:'old'},selectedCollection:{area_id:'old-area'}}],
  ]) assert.deepEqual(resolveEditorContext({kind,active,...selected}).defaults,{});
});

test('explicit foreign or null subject scope never inherits unrelated collection area', () => {
  const context = {kind:'Task',active:'subject:s',selectedSubject:{id:'s'},selectedCollection:{id:'table',area_id:'area'}};
  for (const subject_id of [null,'foreign']) {
    assert.deepEqual(resolveEditorContext({...context,defaults:{data:{subject_id}}}).defaults,{data:{subject_id}});
  }
  assert.deepEqual(resolveEditorContext({...context,defaults:{preserveScope:true,data:{parent_id:'p'}}}).defaults,{preserveScope:true,data:{parent_id:'p'}});
});

test('collection row defaults identify the current collection without replacing an explicit source', () => {
  const context = {kind:'CollectionRecord',active:'collection:local',selectedCollection:{id:'local'}};
  assert.deepEqual(resolveEditorContext(context).defaults,{collection_id:'local'});
  assert.deepEqual(resolveEditorContext({...context,defaults:{collection_id:'foreign'}}).defaults,{collection_id:'foreign'});
  assert.deepEqual(resolveEditorContext({...context,selectedCollection:{id:'old'}}).defaults,{});
});

test('mobile page creation uses canonical task ownership, dates and adaptive area modes', () => {
  const intent = (active, workspace = {}, week) => {
    const [kind, , defaults] = pageCreation({ active, ...workspace }, week);
    return resolveEditorContext({ active, kind, defaults, ...workspace, now: new Date(2026, 11, 6, 10) });
  };
  assert.deepEqual(intent('inbox'), { kind:'Task', defaults:{} });
  assert.equal(new Date(intent('today').defaults.data.scheduled_at).getDate(), 6);
  assert.equal(new Date(intent('week', {}, { offset: 1, dates: [{ key:'2026-12-07' }] }).defaults.data.scheduled_at).getDate(), 7);
  assert.equal(intent('project:p', { selectedProject: { id:'p' } }).defaults.project_id, 'p');
  const area = { selectedArea: { id:'a' } };
  assert.equal(intent('area:a', area).defaults.area_id,'a');
  assert.equal(intent('area:a',{ ...area, areaMode:'finance' }).kind,'Expense');
  assert.equal(intent('area:a',{ ...area, areaMode:'study' }).defaults.subjectCreation,true);
  assert.equal(pageCreation({ active:'archive' }),null);
});
