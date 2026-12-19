import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDomBundle} from './test-ui-bundle.mjs';
import {JSDOM} from 'jsdom';
import {schemaInfo} from './schema.mjs';

const bundle=buildDomBundle({
  entryPoints:['lifeos/ui/react-app.jsx'],
  bundle:true,
  platform:'browser',
  format:'iife',
  target:'es2022',
  write:false
});

const waitFor=async(predicate,message='expected UI state did not appear')=>{
  for(let attempt=0;attempt<100;attempt++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.ok(predicate(),`${message}; body=${globalThis.document?.body?.textContent}; errors=${globalThis.__domTestErrors?.join(' | ')}`);
};

test('mounted task editor creates a task without React runtime errors',async t=>{
  const dom=new JSDOM('<!doctype html><div id="page"></div>',{
    url:'https://lifeos.test/lifeos#tasks',
    pretendToBeVisual:true,
    runScripts:'outside-only'
  });
  const {window}=dom;
  const originalConsoleError=console.error;
  const globals=['window','document','navigator','location','history','addEventListener','removeEventListener','requestAnimationFrame','cancelAnimationFrame','fetch'];
  const originalGlobals=new Map(globals.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const errors=[];
  const unhandled=[];
  console.error=(...args)=>errors.push(args.map(String).join(' '));
  const onUnhandled=reason=>unhandled.push(reason);
  process.on('unhandledRejection',onUnhandled);
  const created=[];
  const requests=[];
  const schemas=schemaInfo();
  const tasks=[{id:'los_cccccccccccccccccccccccccccccccc',kind:'Task',title:'Existing task',revision:1,area_id:null,project_id:null,data:{status:'todo',repeat:'weekly',due_date:'2026-12-07',section_id:'los_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}}];
  let failFirstCompletion=true;
  const completionReceipts=new Map();

  Object.defineProperty(globalThis,'window',{configurable:true,value:window});
  Object.defineProperty(globalThis,'document',{configurable:true,value:window.document});
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:window.navigator});
  Object.defineProperty(globalThis,'location',{configurable:true,value:window.location});
  Object.defineProperty(globalThis,'history',{configurable:true,value:window.history});
  Object.defineProperty(globalThis,'addEventListener',{configurable:true,value:window.addEventListener.bind(window)});
  Object.defineProperty(globalThis,'removeEventListener',{configurable:true,value:window.removeEventListener.bind(window)});
  Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:window.requestAnimationFrame.bind(window)});
  Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:window.cancelAnimationFrame.bind(window)});
  const mockFetch=async(url,options={})=>{
    const op=String(url).split('/').at(-1);
    const args=JSON.parse(options.body||'{}');
    requests.push({op,args});
    if(op==='schema')return Response.json({status:'ok',...schemas});
    if(op==='list'){
      const items=args.kind==='Task'?tasks:args.kind==='Section'?[{id:'los_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',kind:'Section',title:'Focus',revision:1,data:{scope_type:'global',position:0}}]:[];
      return Response.json({status:'ok',items,next_cursor:null});
    }
    if(op==='create'){
      created.push(args);
      const record={id:'los_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',kind:args.kind,title:args.title,data:args.kind==='Task'?{...args.data,repeat:'weekly',due_date:'2026-12-07'}:args.data,project_id:args.project_id||null,revision:1};
      tasks.push(record);
      return Response.json({status:'ok',record});
    }
    if(op==='update'){
      const record=tasks.find(task=>task.id===args.id);
      if(!record)throw new Error(`Missing synthetic task ${args.id}`);
      Object.assign(record,{revision:record.revision+1,data:{...record.data,...args.data}});
      return Response.json({status:'ok',record});
    }
    if(op==='complete_tree'){
      if(completionReceipts.has(args.mutation_key))return Response.json(completionReceipts.get(args.mutation_key));
      const record=tasks.find(task=>task.id===args.id);
      if(!record)throw new Error(`Missing synthetic task ${args.id}`);
      const next={...record,id:'los_dddddddddddddddddddddddddddddddd',revision:1,data:{...record.data,status:'todo',due_date:'2026-12-14'}};
      tasks.push(next);
      record.data={...record.data,status:'done',completed_at:'2026-12-07T09:00:00.000Z'};
      record.revision++;
      const response={status:'ok',records:[record,next]};
      completionReceipts.set(args.mutation_key,structuredClone(response));
      if(failFirstCompletion){failFirstCompletion=false;throw new Error('Response lost after commit');}
      return Response.json(response);
    }
    throw new Error(`Unexpected API operation: ${op}`);
  };
  window.fetch=mockFetch;
  Object.defineProperty(globalThis,'fetch',{configurable:true,value:mockFetch});

  t.after(()=>{
    console.error=originalConsoleError;
    process.removeListener('unhandledRejection',onUnhandled);
    window.close();
    for(const [name,descriptor] of originalGlobals){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
  });

  try{
    window.eval(bundle);
    const newTaskButton=()=>window.document.querySelector('.page-task-add[aria-label="Add task"]');
    await waitFor(()=>newTaskButton(),'task list failed to load');
    assert.match(window.document.body.textContent,/Existing task/);
    const sectionToggle=window.document.querySelector('.section-head');
    assert.ok(sectionToggle,'section header rendered');
    const unsectioned=()=>window.document.querySelector('.task-section[data-section-key="unsectioned"]');
    assert.equal(window.document.querySelector('.task-sections').firstElementChild,unsectioned());
    assert.equal(unsectioned().querySelectorAll('.task-row').length,0);
    assert.equal(unsectioned().querySelectorAll('[aria-label="Add task"]').length,1);
    assert.equal(newTaskButton().textContent.trim(),'Add task');
    assert.equal(window.document.querySelector('.list-summary'),null);
    sectionToggle.click();
    await waitFor(()=>sectionToggle.getAttribute('aria-expanded')==='false');
    assert.equal(sectionToggle.getAttribute('aria-expanded'),'false');
    newTaskButton().click();
    await waitFor(()=>window.document.querySelector('.inline-task-add'));
    assert.equal(window.document.querySelector('form[aria-label="Create task"]'),null,'no separate create dialog');
    assert.ok(window.document.querySelector('.inline-task-add [aria-label="Section"]'),'section menu control rendered in place');

    const title=window.document.querySelector('.inline-task-add [aria-label="Task name"]');
    const setter=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set;
    setter.call(title,'Prepare weekly review');
    title.dispatchEvent(new window.Event('input',{bubbles:true}));
    window.document.querySelector('.inline-task-add button[type="submit"]').click();

    await waitFor(()=>created.length===1);
    assert.equal(created[0].kind,'Task');
    assert.equal(created[0].title,'Prepare weekly review');
    assert.equal(created[0].data.status,'todo');
    assert.equal(created[0].data.section_id,null);
    await waitFor(()=>!window.document.querySelector('.inline-task-add'));
    await waitFor(()=>window.document.body.textContent.includes('Prepare weekly review'));
    await waitFor(()=>unsectioned().querySelectorAll('.task-row').length===1);
    assert.ok(window.document.querySelector('.task-sections'),'task list and section remain mounted after create');
    assert.equal(window.document.querySelector('.section-head').getAttribute('aria-expanded'),'false','collapsed section state survives task creation');
    window.document.querySelector('[aria-label="Complete Prepare weekly review"]').click();
    await waitFor(()=>window.document.body.textContent.includes('The result is unknown. Retry the same request to check it.'));
    const repeatCreates=requests.filter(request=>request.op==='create'&&request.args.mutation_key.startsWith('repeat_'));
    assert.equal(repeatCreates.length,0,'legacy completion never sends a separate create');
    assert.equal(tasks.filter(task=>task.title==='Prepare weekly review'&&task.data.status==='todo').length,1);
    const firstCompletion=requests.find(request=>request.op==='complete_tree');
    assert.ok(firstCompletion,'completion request was sent');
    assert.equal(firstCompletion.args.legacy_zone,Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');
    const retryButton=[...window.document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Retry');
    assert.ok(retryButton,'unknown completion exposes a retry action');
    retryButton.click();
    await waitFor(()=>requests.filter(request=>request.op==='complete_tree').length===2);
    await waitFor(()=>window.document.body.textContent.includes('Task completed'));
    const completionRequests=requests.filter(request=>request.op==='complete_tree');
    assert.deepEqual(completionRequests[1].args,firstCompletion.args,'retry reuses the exact frozen completion arguments');
    assert.equal(requests.filter(request=>request.op==='create'&&request.args.mutation_key.startsWith('repeat_')).length,0,'retry does not create a separate occurrence');
    assert.equal(tasks.filter(task=>task.title==='Prepare weekly review'&&task.data.status==='todo').length,1);
    assert.equal(tasks.filter(task=>task.title==='Prepare weekly review').length,2);
    await waitFor(()=>unsectioned().querySelectorAll('.task-row').length===1);
    assert.ok(window.document.querySelector('.task-sections'),'task list and section remain mounted after completion');
    assert.equal(window.document.querySelector('.section-head').getAttribute('aria-expanded'),'false','collapsed section state survives task completion');
    await new Promise(resolve=>setTimeout(resolve,30));
    assert.deepEqual(unhandled,[]);
    assert.deepEqual(errors,[]);
  }finally{
    if(window.document.body)window.document.body.innerHTML='';
  }
});
