import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readLifeOSStyles} from '../scripts/lifeos-styles.mjs';
import {buildDomBundle} from './test-ui-bundle.mjs';
import {JSDOM} from 'jsdom';
import {calendarBounds,localDate} from './ui/config.mjs';

const bundle=buildDomBundle({
  stdin:{
    contents:`import React from 'react';import {createRoot} from 'react-dom/client';import WeekView from './lifeos/ui/pages/week/WeekPage.jsx';import {Header} from './lifeos/ui/app/layout/Header.jsx';import {useWeekNavigation} from './lifeos/ui/pages/week/useWeekNavigation.mjs';function Harness(props){const weekNavigation=useWeekNavigation(true);return React.createElement(React.Fragment,null,React.createElement(Header,{active:'week',weekNavigation}),React.createElement(WeekView,{...props,weekNavigation}));}const root=createRoot(document.getElementById('root'));window.mountWeekView=props=>root.render(React.createElement(Harness,props));`,
    resolveDir:process.cwd(),
    sourcefile:'week-view-test.jsx',
    loader:'jsx'
  },
  bundle:true,
  platform:'browser',
  format:'iife',
  target:'es2022',
  write:false
});

const waitFor=async predicate=>{
  for(let attempt=0;attempt<100;attempt++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.ok(predicate(),'expected WeekView DOM state did not appear');
};

test('WeekView renders seven day sections, groups scheduled dates, moves tasks, adds scheduled tasks and navigates weeks',async t=>{
  const dom=new JSDOM(`<!doctype html><head><style>${await readLifeOSStyles()}</style></head><body><div id="root"></div></body>`,{
    url:'https://lifeos.test/lifeos#week',
    pretendToBeVisual:true,
    runScripts:'outside-only'
  });
  const {window}=dom;
  const names=['window','document','navigator','location','history','requestAnimationFrame','cancelAnimationFrame'];
  const originalGlobals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const originalConsoleError=console.error;
  const errors=[];
  console.error=(...args)=>errors.push(args.map(String).join(' '));
  for(const [name,value] of Object.entries({
    window,
    document:window.document,
    navigator:window.navigator,
    location:window.location,
    history:window.history,
    requestAnimationFrame:window.requestAnimationFrame.bind(window),
    cancelAnimationFrame:window.cancelAnimationFrame.bind(window)
  }))Object.defineProperty(globalThis,name,{configurable:true,value});

  t.after(()=>{
    console.error=originalConsoleError;
    window.close();
    for(const [name,descriptor] of originalGlobals){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
  });

  try{
    window.eval(bundle);
    const {weekStart}=calendarBounds();
    const second=day=>{
      const date=new Date(`${day}T12:00:00`);
      date.setDate(date.getDate()+1);
      return localDate(date.toISOString());
    };
    const monday=weekStart;
    const tuesday=second(monday);
    const thursday=[0,1,2].reduce(day=>second(day),monday);
    const tasks=[
      {id:'scheduled-priority',title:'Scheduled priority',data:{scheduled_at:`${tuesday}T15:30:00.000Z`,due_date:monday}},
      {id:'due-only',title:'Due only',data:{due_date:monday}},
      {id:'backlog',title:'Outside this week',data:{due_date:'2000-01-01'}}
    ];
    const calls=[];
    window.mountWeekView({
      tasks,
      onAdd:(...args)=>calls.push(['add',...args]),
      onOpen:(...args)=>calls.push(['open',...args]),
      onMoveDate:(...args)=>calls.push(['move',...args]),
      onComplete:()=>{}
    });

    await waitFor(()=>window.document.querySelectorAll('.week-view-day').length===7);
    const lane=key=>window.document.getElementById('week-day-'+key);
    assert.equal(window.document.querySelectorAll('.week-view-day h2 time').length,7);
    assert.equal(window.document.querySelectorAll('.week-view-day.is-today .week-today-label').length,1);
    assert.equal(lane(tuesday).querySelector('.week-view-count').textContent,'1');
    assert.equal(lane(monday).querySelector('.week-view-count'),null);
    assert.equal(window.document.querySelectorAll('.week-day-jump-dot[data-has-tasks="true"]').length,1);

    assert.ok(lane(monday),'Monday lane exists');
    assert.doesNotMatch(lane(monday).textContent,/Due only/);
    assert.doesNotMatch(lane(monday).textContent,/Scheduled priority/,'scheduled day takes priority over due date');
    assert.match(lane(tuesday).textContent,/Scheduled priority/);
    assert.equal(window.document.querySelector('.week-view [aria-label="Unscheduled"]'),null);
    assert.equal(window.document.querySelector('[aria-label="Unscheduled tasks"]'),null);
    const options=window.document.querySelector('button[aria-label="Page options"]');
    // JSDOM has no layout. The menu closes automatically for offscreen or hidden anchors.
    const anchor=new window.DOMRect(340,12,40,40);
    options.getBoundingClientRect=()=>anchor;
    options.getClientRects=()=>[anchor];
    options.click();
    await waitFor(()=>window.document.querySelector('[data-menu-item="Unscheduled"]'));
    const unscheduled=window.document.querySelector('[data-menu-item="Unscheduled"]');
    assert.equal(unscheduled.getAttribute('aria-pressed'),'false');
    unscheduled.click();
    await waitFor(()=>window.document.querySelector('[aria-label="Unscheduled tasks"]'));
    assert.match(window.document.querySelector('[aria-label="Unscheduled tasks"]').textContent,/Outside this week/);
    assert.match(window.document.querySelector('[aria-label="Unscheduled tasks"]').textContent,/Due only/);
    assert.equal(window.document.querySelectorAll('.week-view-task select').length,0);
    assert.equal(window.document.querySelectorAll('.week-view-day .week-view-empty').length,7);

    window.document.querySelector('[aria-label="Move Due only"]').click();
    await waitFor(()=>window.document.querySelector('.week-move-dialog'));
    const targetLabel=new Date(thursday+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',day:'numeric',month:'long'});
    [...window.document.querySelectorAll('.week-move-options button')].find(button=>button.textContent===targetLabel).click();
    assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),['move',tasks[1],thursday]);

    const addButton=window.document.querySelector(`[aria-label="Add task on ${thursday}"]`);
    addButton.click();
    const addCall=calls.at(-1);
    assert.equal(addCall[1],'Task');
    assert.equal(localDate(addCall[2].data.scheduled_at),thursday);
    assert.equal(addCall[2].data.due_date,undefined,'adding a task schedules it without setting a deadline');

    assert.equal(window.document.querySelector('[aria-label="Week layout"]'),null);
    assert.equal(window.document.querySelectorAll('.week-view [aria-label="Next week"]').length,0);
    const initialDays=[...window.document.querySelectorAll('.week-view-day time')].map(node=>node.dateTime);
    const initialLabel=window.document.querySelector('.header [data-week-range]').textContent;
    window.document.querySelector('[aria-label="Next week"]').click();
    await waitFor(()=>window.document.querySelector('.header [data-week-range]').textContent!==initialLabel);
    const nextLabel=window.document.querySelector('.header [data-week-range]').textContent;
    const nextDays=[...window.document.querySelectorAll('.week-view-day time')].map(node=>node.dateTime);
    assert.equal(nextDays[0],second(initialDays.at(-1)));
    assert.equal(nextDays.length,7);
    window.document.querySelector('[aria-label="Previous week"]').click();
    await waitFor(()=>window.document.querySelector('.header [data-week-range]').textContent===initialLabel);
    window.document.querySelector('[aria-label="Previous week"]').click();
    await waitFor(()=>window.document.querySelector('.header [data-week-range]').textContent!==initialLabel&&window.document.querySelector('.header [data-week-range]').textContent!==nextLabel);
    const current = window.document.querySelector('[aria-description="Return to this week"]');
    assert.equal(current.textContent, window.document.querySelector('.header [data-week-range]').textContent);
    current.click();
    await waitFor(()=>window.document.querySelector('.header [data-week-range]').textContent===initialLabel);
    assert.deepEqual([...window.document.querySelectorAll('.week-view-day time')].map(node=>node.dateTime),initialDays);
    assert.deepEqual(errors,[]);
  }finally{
    window.document.getElementById('root').replaceChildren();
  }
});
