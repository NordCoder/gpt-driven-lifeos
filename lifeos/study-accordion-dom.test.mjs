import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readLifeOSStyles} from '../scripts/lifeos-styles.mjs';
import {buildDomBundle} from './test-ui-bundle.mjs';
import {JSDOM} from 'jsdom';

const bundle=buildDomBundle({
  stdin:{
    contents:`import React from 'react';import {createRoot} from 'react-dom/client';import StudyAccordion from './lifeos/ui/pages/study/StudyAccordion.jsx';const root=createRoot(document.getElementById('root'));window.mountStudyAccordion=props=>root.render(React.createElement(StudyAccordion,props));`,
    resolveDir:process.cwd(),
    sourcefile:'study-accordion-test.jsx',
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
  assert.ok(predicate(),'expected StudyAccordion DOM state did not appear');
};

test('StudyAccordion expands in place, shows state color and wires task and note actions',async t=>{
  const dom=new JSDOM(`<!doctype html><head><style>${await readLifeOSStyles()}</style></head><body><div id="root"></div></body>`,{
    url:'https://lifeos.test/lifeos#area:study',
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
    const subject={id:'subject-1',title:'Mathematics',data:{state:'В процессе',points:42,maximum:100,teacher:'Teacher'}};
    const task={id:'task-1',title:'Review integrals',data:{subject_id:subject.id,status:'doing'}};
    const doneTask={id:'task-2',title:'Finished integral',data:{subject_id:subject.id,status:'done'}};
    const cancelledTask={id:'task-3',title:'Dropped integral',data:{subject_id:subject.id,status:'cancelled'}};
    const note={id:'note-1',title:'Lecture notes',data:{subject_id:subject.id,date:'2026-12-07'}};
    const second={id:'subject-2',title:'Physics',data:{state:'active'}};
    const actions=[];
    const toggles=[];
    window.mountStudyAccordion({
      subjects:[subject,second],tasks:[task,doneTask,cancelledTask],notes:[note],
      onOpen:(...args)=>actions.push(['open',...args]),
      onAdd:(...args)=>actions.push(['add',...args]),
      onEditSubject:()=>{},onComplete:()=>{},onToggle:(s,open)=>toggles.push([s.id,open])
    });

    await waitFor(()=>window.document.querySelector('.study-subject-toggle'));
    const subjectNode=window.document.querySelector('.study-subject');
    const toggle=window.document.querySelector('.study-subject-toggle');
    const state=window.document.querySelector('.study-subject-state');
    assert.ok(toggle.matches(".browse-card .browse-row"));
    assert.equal(window.document.querySelectorAll(".study-subject-state").length,1);
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    assert.equal(state.textContent,'В процессе');
    assert.ok(state.classList.contains('study-state-progress'));
    assert.ok(state.classList.contains('study-state-progress'),'semantic progress color class is applied');

    const content=window.document.querySelector('.study-subject-content');
    assert.equal(content.parentElement.parentElement.getAttribute('aria-hidden'),'true');
    toggle.click();
    await waitFor(()=>toggle.getAttribute('aria-expanded')==='true');
    assert.equal(content.parentElement.parentElement.hasAttribute('aria-hidden'),false);
    assert.equal(window.document.querySelector('.study-subject'),subjectNode,'expand stays in the same subject DOM node');
    assert.equal(window.location.hash,'#area:study','expand does not navigate away');
    assert.equal(window.document.querySelectorAll('.study-task').length,1,'completed and cancelled tasks are not listed');
    assert.equal(window.document.querySelector('.study-subject-count'),null,'decorative counts are not rendered');

    window.document.querySelector('.study-task .task-row-title').click();
    window.document.querySelector('[aria-label="Add task to Mathematics"]').click();
    window.document.querySelector('.study-note').click();
    window.document.querySelector('[aria-label="Add note to Mathematics"]').click();
    assert.equal(JSON.stringify(actions),JSON.stringify([
      ['open','Task',task],
      ['add','Task',{data:{subject_id:subject.id}}],
      ['open','JournalEntry',note],
      ['add','JournalEntry',{data:{subject_id:subject.id}}]
    ]));
    const secondToggle=window.document.querySelectorAll('.study-subject-toggle')[1];
    secondToggle.click();
    await waitFor(()=>secondToggle.getAttribute('aria-expanded')==='true');
    assert.equal(toggle.getAttribute('aria-expanded'),'true');
    window.document.querySelector('.study-disclosure-tools button').click();
    await waitFor(()=>toggle.getAttribute('aria-expanded')==='false'&&secondToggle.getAttribute('aria-expanded')==='false');
    window.document.querySelector('.study-disclosure-tools button').click();
    await waitFor(()=>toggle.getAttribute('aria-expanded')==='true'&&secondToggle.getAttribute('aria-expanded')==='true');
    assert.deepEqual(toggles,[[subject.id,true],[second.id,true],[subject.id,false],[second.id,false],[subject.id,true],[second.id,true]]);
    assert.equal(window.document.querySelectorAll('.subject-detail-actions').length,0);
    assert.equal(window.document.querySelectorAll('.subject-score').length,1);
    assert.equal(window.document.querySelectorAll('.study-subject-content .subject-score').length,0);
    assert.deepEqual(errors,[]);
  }finally{
    window.document.getElementById('root').replaceChildren();
  }
});
