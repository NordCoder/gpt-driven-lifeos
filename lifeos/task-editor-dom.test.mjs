import {test} from 'node:test';
import {taskLists} from './domain/task-lists.mjs';
import assert from 'node:assert/strict';
import {buildDomBundle} from './test-ui-bundle.mjs';
import {JSDOM} from 'jsdom';

const bundle = buildDomBundle({
  stdin: {
    contents: `
      import React from 'react';
      import {flushSync} from 'react-dom';
      import {createRoot} from 'react-dom/client';
      import TaskEditor from './lifeos/ui/features/task-editor/TaskEditor.jsx';
      // Commit the concurrent root before measuring listener registrations.
      window.__mount = (props, el) => flushSync(() =>
        createRoot(el).render(React.createElement(TaskEditor, props))
      );
    `,
    resolveDir: process.cwd(),
    loader: 'jsx',
  },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  write: false,
});

const tick = () => new Promise(resolve => setTimeout(resolve, 150));

function setup(beforeEval) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://lifeos.test/lifeos#tasks',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  const {window} = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: window.navigator});
  beforeEval?.(window);
  window.eval(bundle);
  return window;
}

function mount(window, props = {}) {
  let closes = 0;
  const full = {
    record: null, defaults: {}, taskRecords: [], projects: [], sections: [],
    onClose: () => { closes += 1; }, onSubmit: () => {}, ...props,
  };
  window.__mount(full, window.document.getElementById('root'));
  return {closes: () => closes};
}

function type(window, element, value) {
  const proto = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
  element.dispatchEvent(new window.Event('input', {bubbles: true}));
}

test('task editor registers window listeners once, keeps Escape/outside behaviour', async () => {
  let keydownAdds = 0;
  let pointerAdds = 0;
  const window = setup(w => {
    const originalWindowAdd = w.addEventListener.bind(w);
    const originalDocumentAdd = w.document.addEventListener.bind(w.document);
    w.addEventListener = (type, ...rest) => {
      if (type === 'keydown') keydownAdds += 1;
      return originalWindowAdd(type, ...rest);
    };
    w.document.addEventListener = (type, ...rest) => {
      if (type === 'pointerdown') pointerAdds += 1;
      return originalDocumentAdd(type, ...rest);
    };
  });
  const document = window.document;
  const {closes} = mount(window);
  await tick();

  assert.equal(keydownAdds, 1, 'keydown listener registered once on mount');
  assert.equal(pointerAdds, 1, 'pointerdown listener registered once on mount');

  const textarea = document.querySelector('#task-editor-title');
  assert.ok(textarea, 'title textarea rendered');
  for (const value of ['W', 'Wr', 'Wri', 'Writ', 'Write']) {
    type(window, textarea, value);
    await tick();
  }

  assert.equal(keydownAdds, 1, 'typing must not re-register the keydown listener');
  assert.equal(pointerAdds, 1, 'typing must not re-register the pointerdown listener');

  const dateButton = document.querySelector('button[aria-label="Deadline"]');
  assert.ok(dateButton, 'date tool button rendered');
  dateButton.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));
  await tick();
  assert.ok(document.querySelector('#quick-add-date-popover'), 'date popover opens');

  window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await tick();
  assert.equal(closes(), 0, 'first Escape closes the popover, not the editor');
  assert.equal(document.querySelector('#quick-add-date-popover'), null, 'popover closed');

  window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await tick();
  assert.equal(closes(), 1, 'second Escape closes the editor');

  document.body.dispatchEvent(new window.Event('pointerdown', {bubbles: true}));
  await tick();
  assert.equal(closes(), 2, 'outside pointerdown closes the editor');
});

test('choosing a status suggestion clears the typed status draft', async () => {
  const window = setup();
  const document = window.document;
  mount(window);
  await tick();

  const textarea = document.querySelector('#task-editor-title');
  type(window, textarea, 'Write report @');
  await tick();
  assert.ok(document.querySelector('.quick-add-suggestions'), 'suggestions open for a trailing @');

  const draft = document.querySelector('#quick-add-status');
  assert.ok(draft, 'status draft input rendered');
  type(window, draft, 'later');
  await tick();
  assert.equal(draft.value, 'later');

  const firstSuggestion = document.querySelector('.quick-add-suggestions button[role="option"]');
  assert.ok(firstSuggestion, 'status suggestion rendered');
  firstSuggestion.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));
  await tick();
  assert.equal(document.querySelector('.quick-add-suggestions'), null, 'suggestions closed after choosing');

  type(window, textarea, 'Write report @');
  await tick();
  const reopened = document.querySelector('#quick-add-status');
  assert.ok(reopened, 'suggestions reopened');
  assert.equal(reopened.value, '', 'stale status draft must not survive the previous pick');
});

test('section list shows global sections plus the selected project only', async () => {
  const window = setup();
  const document = window.document;
  mount(window, {
    defaults: {project_id: 'p1'},
    projects: [{id: 'p1', title: 'Project one'}, {id: 'p2', title: 'Project two'}],
    sections: [
      {id: 's1', title: 'Global', data: {scope_type: 'global'}},
      {id: 's2', title: 'Own project', data: {scope_type: 'project', scope_id: 'p1'}},
      {id: 's3', title: 'Other project', data: {scope_type: 'project', scope_id: 'p2'}},
      {id: 's4', title: 'Legacy', data: {}},
    ],
  });
  await tick();

  document.querySelector('button[aria-label="Section"]').dispatchEvent(new window.MouseEvent('click', {bubbles: true}));
  await tick();

  const options = [...document.querySelectorAll('.quick-add-popover-section option')].map(option => option.textContent);
  assert.deepEqual(options, ['No section', 'Global', 'Own project', 'Legacy']);
});


test('editor keeps the deadline while editing and clearing the scheduled day', async () => {
  const window = setup();
  const document = window.document;
  const submitted = [];
  mount(window, {
    record: {id:'plan-task',title:'Plan task',data:{due_date:'2027-01-10',scheduled_at:new Date(2027,0,4,9,15).toISOString(),scheduled_has_time:true}},
    onSubmit: value => submitted.push(value),
  });
  await tick();
  document.querySelector('button[aria-label="Scheduled"]').click();
  await tick();
  const panel = () => document.querySelector('#quick-add-schedule-popover');
  const select = day => panel().querySelector('[data-calendar-day="'+day+'"]');
  const done = () => panel().querySelector('button[aria-label="Done"]');
  assert.equal(select('2027-01-04').getAttribute('aria-pressed'),'true');
  select('2027-01-05').click();
  await tick();
  assert.equal(select('2027-01-05').getAttribute('aria-pressed'),'true');
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted.length,0,'unconfirmed calendar must not submit the form');
  done().click();
  await tick();
  assert.equal(panel(),null);
  assert.equal(submitted.length,0,'confirming a composer property only updates its draft');
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[0].data.due_date,'2027-01-10');
  assert.equal(submitted[0].data.scheduled_at,new Date(2027,0,5,9,15).toISOString());
  assert.equal(submitted[0].data.scheduled_has_time,true);
  await tick();
  document.querySelector('button[aria-label="Scheduled"]').click();
  await tick();
  const clear = () => [...panel().querySelectorAll('button')].find(button=>button.textContent.trim()==='No date');
  clear().click();
  await tick();
  panel().querySelector('button[aria-label="Cancel"]').click();
  await tick();
  document.querySelector('button[aria-label="Scheduled"]').click();
  await tick();
  assert.equal(select('2027-01-05').getAttribute('aria-pressed'),'true','cancel restores accepted day');
  clear().click();
  await tick();
  done().click();
  await tick();
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[1].data.scheduled_at,null);
  assert.equal(submitted[1].data.scheduled_has_time,false);
  assert.equal(submitted[1].data.due_date,'2027-01-10');
  window.close();
});


test('inline editor creates a timed task with explicit metadata without opening a dialog', async () => {
  const window = setup();
  const document = window.document;
  const submitted = [];
  mount(window, {inline:true, defaults:{inlineScope:'test-time',data:{subject_id:'subject',section_id:'section'}}, onSubmit:value=>submitted.push(value)});
  await tick();
  const form=document.querySelector('form[aria-label="Quick add task"]');
  assert.ok(form);
  assert.equal(form.getAttribute('role'),null);
  type(window,form.querySelector('[aria-label="Task name"]'),'Read tomorrow #docs');
  form.querySelector('button[aria-label="Scheduled"]').click();
  await tick();
  const panel = () => form.querySelector('#inline-task-schedule-popover') || form.querySelector('.quick-add-popover-schedule');
  type(window,panel().querySelector('input[type="text"]'),'2027-01-05');
  await tick();
  [...panel().querySelectorAll('button')].find(button=>button.textContent.trim()==='Apply').click();
  await tick();
  assert.equal(panel().querySelector('[data-calendar-day="2027-01-05"]').getAttribute('aria-pressed'),'true');
  panel().querySelector('button[aria-label="Time"]').click();
  await tick();
  type(window,form.querySelector('[aria-label="Scheduled time"]'),'09:15');
  await tick();
  panel().querySelector('button[aria-label="Done with time"]').click();
  await tick();
  assert.equal(submitted.length,0);
  panel().querySelector('button[aria-label="Done"]').click();
  const title = form.querySelector('[aria-label="Task name"]');
  title.focus();
  await tick();
  assert.ok(document.activeElement===title,'delayed picker focus must respect a new text selection');
  assert.equal(submitted.length,0);
  form.querySelector('button[type="submit"]').click();
  assert.equal(submitted[0].title,'Read tomorrow #docs');
  assert.equal(submitted[0].data.scheduled_at,new Date(2027,0,5,9,15).toISOString());
  assert.equal(submitted[0].data.scheduled_has_time,true);
  assert.equal(submitted[0].data.due_date,null);
  assert.equal(submitted[0].data.subject_id,'subject');
  assert.equal(submitted[0].data.section_id,'section');
});

test('existing literal task titles do not acquire implicit dates, labels or recurrence on edit', async () => {
  const window = setup();
  const document = window.document;
  const submitted = [];
  const title = 'Отчёт завтра #проект каждый день';
  mount(window, {record:{id:'literal-title',title,data:{due_date:'2027-01-10',labels:'original',repeat:'weekly'}},
    onSubmit:value=>submitted.push(value)});
  await tick();
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[0].title,title);
  assert.equal(submitted[0].data.due_date,'2027-01-10');
  assert.equal(submitted[0].data.labels,'original');
  assert.equal(submitted[0].data.repeat,'weekly');
  type(window,document.querySelector('#task-editor-title'),'Новый текст завтра #буквально');
  await tick();
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[1].title,'Новый текст завтра #буквально');
  assert.equal(submitted[1].data.due_date,'2027-01-10');
});

test('unsupported new recurrence blocks save but existing legacy recurrence remains editable', async () => {
  const window=setup();
  const document=window.document;
  const submitted=[];
  mount(window,{record:{id:'legacy-repeat',title:'Legacy task',data:{repeat:'monthly'}},onSubmit:value=>submitted.push(value)});
  await tick();
  const save=document.querySelector('button[type="submit"]');
  assert.equal(save.disabled,false);
  save.click();
  assert.equal(submitted[0].data.repeat,'monthly');
  document.querySelector('button[aria-label="Repeat"]').click();
  await tick();
  const repeat=document.querySelector('#quick-add-repeat-popover input');
  type(window,repeat,'every 0 days');
  await tick();
  assert.equal(save.disabled,true);
  assert.match(document.querySelector('[role="alert"]').textContent,/Unsupported recurrence/);
  type(window,repeat,'weekly');
  await tick();
  assert.equal(save.disabled,false);
  save.click();
  assert.equal(submitted[1].data.repeat,'weekly');
});

test('task scope options preserve compatible sections and explicit independent relations', async () => {
  const window=setup();
  const document=window.document;
  const submitted=[];
  mount(window,{
    record:{id:'scope-task',title:'Scope task',area_id:'a1',project_id:'p1',data:{subject_id:'u1',section_id:'s1'}},
    projects:[{id:'p1',title:'First project'},{id:'p2',title:'Second project'}],
    catalog:{Area:[{id:'a1',title:'First area'},{id:'a2',title:'Second area'}]},
    sections:[
      {id:'s1',title:'First project section',data:{scope_type:'project',scope_id:'p1'}},
      {id:'s2',title:'Second project section',data:{scope_type:'project',scope_id:'p2'}},
      {id:'a',title:'First area section',data:{scope_type:'area',scope_id:'a1'}},
      {id:'b',title:'Second area section',data:{scope_type:'area',scope_id:'a2'}},
      {id:'u',title:'Subject section',data:{scope_type:'subject',scope_id:'u1'}},
    ],
    onSubmit:value=>submitted.push(value)
  });
  const click=async label=>{document.querySelector('button[aria-label="'+label+'"]').click();await tick()};
  const select=async (element,value)=>{element.value=value;element.dispatchEvent(new window.Event('change',{bubbles:true}));await tick()};
  await tick();
  await click('Project');
  document.querySelector('.task-preserve-links input').click();
  await tick();
  const scopeSelects=document.querySelectorAll('#quick-add-project-popover select');
  await select(scopeSelects[0],'p2');
  await click('Section');
  let section=document.querySelector('#quick-add-section-popover select');
  assert.equal(section.value,'');
  assert.deepEqual([...section.options].map(option=>option.value),['','s2','a','u']);
  await select(section,'a');
  await click('Project');
  await select(document.querySelectorAll('#quick-add-project-popover select')[0],'');
  await click('Section');
  section=document.querySelector('#quick-add-section-popover select');
  assert.equal(section.value,'a');
  await click('Project');
  await select(document.querySelectorAll('#quick-add-project-popover select')[1],'a2');
  await click('Section');
  section=document.querySelector('#quick-add-section-popover select');
  assert.equal(section.value,'');
  assert.deepEqual([...section.options].map(option=>option.value),['','b','u']);
  await select(section,'b');
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[0].project_id,null);
  assert.equal(submitted[0].area_id,'a2');
  assert.equal(submitted[0].data.subject_id,'u1');
  assert.equal(submitted[0].data.section_id,'b');
});

test('smart quick add commits command preview and schedule as one task payload', async () => {
  const window=setup();
  const document=window.document;
  const submitted=[];
  mount(window,{onSubmit:value=>submitted.push(value)});
  await tick();
  type(window,document.querySelector('#task-editor-title'),'Read notes 2090-01-10 p1 %study for 45m');
  await tick();
  assert.equal(document.querySelectorAll('.quick-add-highlight mark').length,4);
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[0].title,'Read notes');
  assert.equal(submitted[0].data.priority,'urgent');
  assert.equal(submitted[0].data.labels,'study');
  assert.equal(submitted[0].data.estimate_minutes,45);
  assert.ok(submitted[0].data.scheduled_at);
});

test('explicit destination suggestion and compatible section persist with range in one payload',async()=>{
 const window=setup(),document=window.document,submitted=[];
 mount(window,{
   defaults:{project_id:'old',area_id:'area',data:{section_id:'old-section',subject_id:'subject'}},
   projects:[{id:'old',title:'Old'},{id:'work',title:'Work Space'}],
   sections:[{id:'old-section',title:'Old Section',data:{scope_type:'project',scope_id:'old'}},
     {id:'next',title:'Next',data:{scope_type:'project',scope_id:'work'}}],
   onSubmit:value=>submitted.push(value)
 });
 await tick();
 const title=document.querySelector('#task-editor-title');
 type(window,title,'Review #project:Wo');
 await tick();
 const suggestion=[...document.querySelectorAll('[aria-label="Destination suggestions"] [role="option"]')].find(x=>x.textContent.trim()==='Work Space');
 assert.ok(suggestion);
 suggestion.click();
 await tick();
 assert.equal(title.value,'Review #project:"Work Space" ');
 type(window,title,title.value+'/Next 2090-01-10 09:00-10:30');
 await tick();
 assert.equal(document.querySelectorAll('.quick-add-highlight mark').length,3);
 document.querySelector('button[type="submit"]').click();
 assert.equal(submitted[0].title,'Review');
 assert.equal(submitted[0].project_id,'work');
 assert.equal(submitted[0].area_id,'area');
 assert.equal(submitted[0].data.subject_id,'subject');
 assert.equal(submitted[0].data.section_id,'next');
 assert.equal(submitted[0].data.estimate_minutes,90);
});


test('long pasted task titles are not truncated and smart parsing still preserves literal text', async () => {
  const window=setup();
  const document=window.document;
  const submitted=[];
  mount(window,{onSubmit:value=>submitted.push(value)});
  await tick();
  const textarea=document.querySelector('#task-editor-title');
  assert.equal(textarea.maxLength,-1);
  const title='Длинно'.repeat(1000);
  type(window,textarea,title+' 2090-01-10 p1');
  await tick();
  assert.equal(textarea.value,title+' 2090-01-10 p1');
  assert.equal(document.querySelectorAll('.quick-add-highlight mark').length,2);
  textarea.scrollTop=100;
  textarea.dispatchEvent(new window.Event('scroll'));
  assert.equal(document.querySelector('.quick-add-highlight').scrollTop,100);
  document.querySelector('button[type="submit"]').click();
  assert.equal(submitted[0].title,title);
  assert.equal(submitted[0].data.priority,'urgent');
  window.close();
});

test('explicit task destinations replace previous scope, including before the first list write', async () => {
  for (const list of [...taskLists,{id:null,title:'Inbox'}]) {
    const window=setup();
    const document=window.document;
    const submitted=[];
    mount(window,{
      record:{id:'scope-task',title:'Move',area_id:'a',project_id:'p',data:{subject_id:'subject',section_id:'section'}},
      projects:[{id:'p',title:'Project'}],
      sections:[{id:'section',data:{scope_type:'project',scope_id:'p'}}],
      catalog:{Area:[{id:'a',title:'Home'}]},
      onSubmit:value=>submitted.push(value)
    });
    await tick();
    document.querySelector('button[aria-label="Project"]').click();
    await tick();
    assert.equal(document.querySelector('select[aria-label="Subject"]'),null);
    const target=[...document.querySelectorAll('.task-destinations button')].find(button=>button.textContent===list.title);
    target.click();
    await tick();
    assert.equal(target.getAttribute('aria-pressed'),'true');
    document.querySelector('button[type="submit"]').click();
    assert.equal(submitted[0].project_id,null);
    assert.equal(submitted[0].area_id,list.id);
    assert.equal(submitted[0].data.subject_id,null);
    assert.equal(submitted[0].data.section_id,null);
  }
});
