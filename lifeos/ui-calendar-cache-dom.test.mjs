import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDomBundle} from './test-ui-bundle.mjs';
import {JSDOM} from 'jsdom';
import {calendarBounds,localDate} from './ui/config.mjs';
import {dayLabel,scheduleAtDay} from './ui/shared/lib/planning-dates.mjs';
import {schemaInfo} from './schema.mjs';

const bundle=buildDomBundle({entryPoints:['lifeos/ui/react-app.jsx'],bundle:true,platform:'browser',format:'iife',target:'es2022',write:false});
const waitFor=async predicate=>{
  for(let attempt=0;attempt<150;attempt++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.ok(predicate(),'expected application state did not appear');
};
const nextDate=date=>{
  const value=new Date(`${date}T12:00:00`);
  value.setDate(value.getDate()+1);
  return localDate(value.toISOString());
};

async function exerciseWorkspace(t,{startupRace=false}={}){
  const dom=new JSDOM('<!doctype html><div id="page"></div>',{url:'https://lifeos.test/lifeos#'+(startupRace?'journal':'home'),pretendToBeVisual:true,runScripts:'outside-only'});
  const {window}=dom;
  const names=['window','document','navigator','location','history','addEventListener','removeEventListener','requestAnimationFrame','cancelAnimationFrame','fetch'];
  const originalGlobals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const originalConsoleError=console.error;
  const errors=[];
  console.error=(...args)=>errors.push(args.map(String).join(' '));
  const {weekStart,today}=calendarBounds();
  const monday=weekStart;
  const wednesday=nextDate(nextDate(monday));
  const destination=wednesday===today?nextDate(wednesday):wednesday;
  const records={
    Task:[{id:'los_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',kind:'Task',title:'Calendar task',revision:1,data:{status:'todo',due_date:today,scheduled_at:`${today}T09:15:00.000Z`}}],
    Event:[{id:'los_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',kind:'Event',title:'Calendar event',revision:1,data:{start:`${today}T10:00:00.000Z`}}]
  };
  const pending=[];
  const requests=[];
  let delayCalendar=false;
  let delayTasks=false;
  const makeResponse=(op,args)=>{
    if(op==='schema')return {status:'ok',...schemaInfo()};
    if(op==='list')return {status:'ok',items:records[args.kind]||[],next_cursor:null};
    if(op==='update'){
      const row=(records.Task||[]).find(item=>item.id===args.id);
      Object.assign(row,{revision:row.revision+1,data:{...row.data,...args.data}});
      return {status:'ok',record:row};
    }
    throw new Error(`Unexpected operation ${op}`);
  };
  const mockFetch=async(url,options={})=>{
    const op=String(url).split('/').at(-1);
    const args=JSON.parse(options.body||'{}');
    requests.push({op,args});
    const shouldDelay=op==='list'&&((delayCalendar&&['Task','Event'].includes(args.kind))||(delayTasks&&args.kind==='Task'));
    if(shouldDelay){const response=makeResponse(op,args);return await new Promise((resolve,reject)=>pending.push({op,args,resolve:()=>resolve(Response.json(response)),reject}))}
    return Response.json(makeResponse(op,args));
  };
  for(const [name,value] of Object.entries({
    window,document:window.document,navigator:window.navigator,location:window.location,history:window.history,
    addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window),
    requestAnimationFrame:window.requestAnimationFrame.bind(window),cancelAnimationFrame:window.cancelAnimationFrame.bind(window),fetch:mockFetch
  }))Object.defineProperty(globalThis,name,{configurable:true,value});
  window.fetch=mockFetch;
  // Model a fragment navigation delivered before the workspace's passive
  // effect subscribes. replaceState changes the URL without dispatching
  // another hashchange, so a missed event cannot accidentally rescue the test.
  let missedStartupHash=false;
  if(startupRace){
    const subscribe=window.addEventListener.bind(window);
    window.addEventListener=(type,listener,options)=>{
      if(type==='hashchange'&&!missedStartupHash){
        missedStartupHash=true;
        window.history.replaceState(null,'','#inbox');
      }
      return subscribe(type,listener,options);
    };
    Object.defineProperty(globalThis,'addEventListener',{configurable:true,value:window.addEventListener});
  }
  const resolvePending=(kind)=>{
    const item=pending.find(entry=>entry.args.kind===kind);
    assert.ok(item,`a pending ${kind} request exists`);
    pending.splice(pending.indexOf(item),1);
    item.resolve();
  };
  t.after(()=>{
    console.error=originalConsoleError;
    window.close();
    for(const [name,descriptor] of originalGlobals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]}
  });

  try{
    window.eval(bundle);
    if(startupRace){
      await waitFor(()=>window.document.querySelector('.inbox-unified')?.textContent.includes('Calendar task'));
      assert.equal(missedStartupHash,true,'the hash changed before the workspace subscribed');
      assert.equal(window.location.hash,'#inbox');
      assert.equal(requests.filter(request=>request.op==='schema').length,1,'only the committed startup route starts loading metadata');
      assert.ok(!requests.some(request=>request.op==='list'&&request.args.kind==='JournalEntry'),'the obsolete Notes route never loads its records');
      assert.deepEqual(errors,[]);
      return;
    }
    await waitFor(()=>window.document.querySelector('.overview-greeting')||window.document.querySelector('.hero'));
    const navButton=label=>[...window.document.querySelectorAll('nav button')].find(button=>button.textContent.trim()===label);
    delayCalendar=true;
    navButton('Calendar').click();
    await waitFor(()=>pending.some(item=>item.args.kind==='Task')&&pending.some(item=>item.args.kind==='Event'));
    assert.ok(window.document.querySelector('.calendar-view'),'calendar grid is visible before network responses settle');
    assert.equal(window.document.querySelectorAll('.month-day').length,42);
    assert.ok(window.document.querySelector('.planning-title .ui-spinner[aria-label="Loading calendar"]'));
    assert.doesNotMatch(window.document.querySelector('.calendar-view').textContent,/Calendar task|Calendar event/,'unresolved calendar starts without stale records');
    resolvePending('Task');
    resolvePending('Event');
    delayCalendar=false;
    await waitFor(()=>window.document.querySelector('.calendar-view')?.textContent.includes('Calendar event'));
    window.document.querySelector('[aria-label="Calendar view"] button[aria-pressed="false"]').click();
    await waitFor(()=>window.document.querySelector('.calendar-view')?.textContent.includes('Calendar task'));

    delayTasks=true;
    navButton('Filters & Labels').click();
    await waitFor(()=>pending.some(item=>item.args.kind==='Task'));
    navButton('Calendar').click();
    await waitFor(()=>window.document.querySelector('.calendar-view')?.textContent.includes('Calendar event'));
    assert.equal(window.document.querySelector('.calendar-title-spinner'),null,'cached calendar returns immediately');
    window.document.querySelector('[aria-label="Calendar view"] button[aria-pressed="false"]').click();
    await waitFor(()=>window.document.querySelector('.calendar-view')?.textContent.includes('Calendar task'));
    resolvePending('Task');
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.doesNotMatch(window.document.querySelector('.calendar-view').textContent,/Stale task response/,'late response from Tasks does not replace the restored Calendar view');

    delayTasks=false;
    navButton('Week').click();
    await waitFor(()=>window.document.querySelector('.week-view-day'));
    await waitFor(()=>window.document.querySelector('button[aria-label="Move Calendar task"]'));
    window.document.querySelector('button[aria-label="Move Calendar task"]').click();
    await waitFor(()=>window.document.querySelector('[role="dialog"][aria-label="Move Calendar task"]'));
    const dialog=window.document.querySelector('[role="dialog"][aria-label="Move Calendar task"]');
    const move=[...dialog.querySelectorAll('button')].find(button=>button.textContent===dayLabel(destination));
    assert.ok(move,'the destination is available in the move dialog');
    const expectedSchedule=scheduleAtDay(destination,records.Task[0].data.scheduled_at);
    move.click();
    await waitFor(()=>requests.some(request=>request.op==='update'&&request.args.id==='los_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'));
    const moveRequest=requests.find(request=>request.op==='update'&&request.args.id==='los_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    assert.deepEqual(moveRequest.args.data,{scheduled_at:expectedSchedule,scheduled_has_time:false});
    assert.equal(records.Task[0].data.due_date,today,'mocked server merge retains the original deadline');
    assert.equal(localDate(records.Task[0].data.scheduled_at),destination);
    assert.deepEqual(errors,[]);
  }finally{
    window.document.body.replaceChildren();
  }
}

test('Startup reconciles a missed Notes-to-Inbox hash change without duplicate foreground loads',async t=>{
  await exerciseWorkspace(t,{startupRace:true});
});

test('Calendar paints immediately, caches loaded data, rejects stale fetches, and week move preserves deadline',async t=>{
  await exerciseWorkspace(t);
});
