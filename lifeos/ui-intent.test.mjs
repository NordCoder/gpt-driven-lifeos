import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {greeting,overviewTasks} from './ui/overview.mjs';
import {parseDateIntent,parseRepeatIntent} from './ui/task-intent.mjs';

const source=readFileSync(new URL('./ui/react-app.jsx',import.meta.url),'utf8');

function declaration(name,nextMarker){
  const start=source.indexOf(`function ${name}(`);
  const end=source.indexOf(nextMarker,start);
  assert.notEqual(start,-1,`${name} exists`);
  assert.notEqual(end,-1,`${name} boundary exists`);
  return source.slice(start,end).trim();
}

function fixedDate(value){
  const RealDate=Date;
  return class extends RealDate{
    constructor(...args){super(...(args.length?args:[value+'T12:00:00']))}
    static now(){return new RealDate(value+'T12:00:00').getTime()}
  };
}

function intentFunctions(today='2026-12-06'){
  const Date=fixedDate(today);
  const dateKey=value=>new Date(value).toISOString().slice(0,10);
  const localDate=()=>today;
  const parser=new Function('Date','dateKey',`const russianWeekdays=${JSON.stringify({понедельник:1,вторник:2,среду:3,среда:3,четверг:4,пятницу:5,пятница:5,субботу:6,суббота:6,воскресенье:0})};${declaration('parseTaskIntent','\nfunction Editor')}\nreturn parseTaskIntent`);
  const repeat=new Function('Date','dateKey','localDate',`const russianWeekdays=${JSON.stringify({понедельник:1,вторник:2,среду:3,среда:3,четверг:4,пятницу:5,пятница:5,субботу:6,суббота:6,воскресенье:0})};${declaration('nextRepeatDate','\nasync function readAll')}\nreturn nextRepeatDate`);
  return {parse:parser(Date,dateKey),next:repeat(Date,dateKey,localDate)};
}

test('Russian relative and numeric dates are parsed and removed from task title',()=>{
  const {parse}=intentFunctions();
  assert.deepEqual(parse('Позвонить врачу завтра'),{title:'Позвонить врачу',due_date:'2026-12-07'});
  assert.deepEqual(parse('Сдать отчёт через 3 дня'),{title:'Сдать отчёт',due_date:'2026-12-09'});
  assert.deepEqual(parse('Оплатить счёт 31.12.2026'),{title:'Оплатить счёт',due_date:'2026-12-31'});
  assert.deepEqual(parse('Встреча 31.02.2026'),{title:'Встреча 31.02.2026'});
  assert.deepEqual(parse('Отчёт в понедельник'),{title:'Отчёт',due_date:'2026-12-07'});
});

test('Russian recurrence phrases are parsed and produce the next occurrence',()=>{
  const {parse,next}=intentFunctions();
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

test('task creation in area, project and subject views carries the selected relation',async()=>{
  const start=source.indexOf('  const add=async(kind,defaults={})=>{');
  const end=source.indexOf('\n\n  useEffect(',start);
  assert.notEqual(start,-1,'add handler exists');
  assert.notEqual(end,-1,'add handler boundary exists');
  const handler=source.slice(start,end).trim();
  async function invoke(active,selectedArea,selectedProject,selectedSubject){
    let editor;
    const setEditor=value=>{editor=value};
    const setNotice=()=>{};
    const setSelectedCollection=()=>{};
    const selectedCollection=null;
    const api=async()=>({record:{id:'synthetic-subject-list'}});
    const kindForView={today:'Task',tasks:'Task'};
    const add=new Function('active','selectedArea','selectedProject','selectedSubject','selectedCollection','setSelectedCollection','setEditor','setNotice','api','kindForView',`${handler};return add`)(active,selectedArea,selectedProject,selectedSubject,selectedCollection,setSelectedCollection,setEditor,setNotice,api,kindForView);
    await add('Task');
    return editor;
  }
  const area=await invoke('area:area-1',{id:'area-1'},null,null);
  assert.equal(area.defaults.area_id,'area-1');
  const project=await invoke('project:project-1',null,{id:'project-1'},null);
  assert.equal(project.defaults.project_id,'project-1');
  const subject=await invoke('subject:subject-1',null,null,{id:'subject-1'});
  assert.deepEqual(subject.defaults.data,{subject_id:'subject-1'});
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
