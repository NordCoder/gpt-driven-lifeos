import {test} from 'node:test';
import {taskLists} from './domain/task-lists.mjs';
import assert from 'node:assert/strict';
import {buildDomBundle} from './test-ui-bundle.mjs';
import {JSDOM} from 'jsdom';

const bundle = buildDomBundle({
  stdin: {
    contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import TaskEditor from './lifeos/ui/features/task-editor/TaskEditor.jsx';
      window.IS_REACT_ACT_ENVIRONMENT = true;
      window.act = React.act;
      const root = createRoot(document.getElementById('root'));
      window.mountEditor = props => React.act(() => root.render(React.createElement(TaskEditor, props)));
      window.unmountEditor = () => React.act(() => root.unmount());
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

function setup(t, beforeEval) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://lifeos.test/lifeos#tasks',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  const {window} = dom;
  beforeEval?.(window);
  window.eval(bundle);
  t.after(() => {
    window.unmountEditor();
    window.close();
  });
  return window;
}

function mount(window, props = {}) {
  let closes = 0;
  const full = {
    record: null, defaults: {}, taskRecords: [], projects: [], sections: [],
    onClose: () => { closes += 1; }, onSubmit: () => {}, ...props,
  };
  window.mountEditor(full);
  return {closes: () => closes};
}

function type(window, element, value) {
  const proto = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
  window.act(() => { element.dispatchEvent(new window.Event('input', {bubbles: true})); });
}

function click(element) {
  element.ownerDocument.defaultView.act(() => element.click());
}

test('task editor registers window listeners once, keeps Escape/outside behaviour', (t) => {
  let keydownAdds = 0;
  let pointerAdds = 0;
  const window = setup(t, w => {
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

  assert.equal(keydownAdds, 1, 'keydown listener registered once on mount');
  assert.equal(pointerAdds, 1, 'pointerdown listener registered once on mount');

  const textarea = document.querySelector('#task-editor-title');
  assert.ok(textarea, 'title textarea rendered');
  for (const value of ['W', 'Wr', 'Wri', 'Writ', 'Write']) {
    type(window, textarea, value);
  }

  assert.equal(keydownAdds, 1, 'typing must not re-register the keydown listener');
  assert.equal(pointerAdds, 1, 'typing must not re-register the pointerdown listener');

  const dateButton = document.querySelector('button[aria-label="Deadline"]');
  assert.ok(dateButton, 'date tool button rendered');
  click(dateButton);
  assert.ok(document.querySelector('#quick-add-date-popover'), 'date popover opens');

  window.act(() => { window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); });
  assert.equal(closes(), 0, 'first Escape closes the popover, not the editor');
  assert.equal(document.querySelector('#quick-add-date-popover'), null, 'popover closed');

  window.act(() => { window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); });
  assert.equal(closes(), 1, 'second Escape closes the editor');

  window.act(() => { document.body.dispatchEvent(new window.Event('pointerdown', {bubbles: true})); });
  assert.equal(closes(), 2, 'outside pointerdown closes the editor');
});

test('choosing a status suggestion clears the typed status draft', (t) => {
  const window = setup(t);
  const document = window.document;
  mount(window);

  const textarea = document.querySelector('#task-editor-title');
  type(window, textarea, 'Write report @');
  assert.ok(document.querySelector('.quick-add-suggestions'), 'suggestions open for a trailing @');

  const draft = document.querySelector('#quick-add-status');
  assert.ok(draft, 'status draft input rendered');
  type(window, draft, 'later');
  assert.equal(draft.value, 'later');

  const firstSuggestion = document.querySelector('.quick-add-suggestions button[role="option"]');
  assert.ok(firstSuggestion, 'status suggestion rendered');
  click(firstSuggestion);
  assert.equal(document.querySelector('.quick-add-suggestions'), null, 'suggestions closed after choosing');

  type(window, textarea, 'Write report @');
  const reopened = document.querySelector('#quick-add-status');
  assert.ok(reopened, 'suggestions reopened');
  assert.equal(reopened.value, '', 'stale status draft must not survive the previous pick');
});

test('section list shows global sections plus the selected project only', (t) => {
  const window = setup(t);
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

  click(document.querySelector('button[aria-label="Section"]'));

  const options = [...document.querySelectorAll('.quick-add-popover-section option')].map(option => option.textContent);
  assert.deepEqual(options, ['No section', 'Global', 'Own project', 'Legacy']);
});


test('editor keeps the deadline while editing and clearing the scheduled day', (t) => {
  const window = setup(t);
  const document = window.document;
  const submitted = [];
  mount(window, {
    record: {id:'plan-task',title:'Plan task',data:{due_date:'2027-01-10',scheduled_at:new Date(2027,0,4,9,15).toISOString(),scheduled_has_time:true}},
    onSubmit: value => submitted.push(value),
  });
  click(document.querySelector('button[aria-label="Scheduled"]'));
  const panel = () => document.querySelector('#quick-add-schedule-popover');
  const select = day => panel().querySelector('[data-calendar-day="'+day+'"]');
  const done = () => panel().querySelector('button[aria-label="Done"]');
  assert.equal(select('2027-01-04').getAttribute('aria-pressed'),'true');
  click(select('2027-01-05'));
  assert.equal(select('2027-01-05').getAttribute('aria-pressed'),'true');
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted.length,0,'unconfirmed calendar must not submit the form');
  click(done());
  assert.equal(panel(),null);
  assert.equal(submitted.length,0,'confirming a composer property only updates its draft');
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].data.due_date,'2027-01-10');
  assert.equal(submitted[0].data.scheduled_at,new Date(2027,0,5,9,15).toISOString());
  assert.equal(submitted[0].data.scheduled_has_time,true);
  click(document.querySelector('button[aria-label="Scheduled"]'));
  const clear = () => [...panel().querySelectorAll('button')].find(button=>button.textContent.trim()==='No date');
  click(clear());
  click(panel().querySelector('button[aria-label="Cancel"]'));
  click(document.querySelector('button[aria-label="Scheduled"]'));
  assert.equal(select('2027-01-05').getAttribute('aria-pressed'),'true','cancel restores accepted day');
  click(clear());
  click(done());
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[1].data.scheduled_at,null);
  assert.equal(submitted[1].data.scheduled_has_time,false);
  assert.equal(submitted[1].data.due_date,'2027-01-10');
});


test('inline editor creates a timed task with explicit metadata without opening a dialog', async (t) => {
  const window = setup(t);
  const document = window.document;
  const submitted = [];
  mount(window, {inline:true, defaults:{inlineScope:'test-time',data:{subject_id:'subject',section_id:'section'}}, onSubmit:value=>submitted.push(value)});
  const form=document.querySelector('form[aria-label="Quick add task"]');
  assert.ok(form);
  assert.equal(form.getAttribute('role'),null);
  type(window,form.querySelector('[aria-label="Task name"]'),'Read tomorrow #docs');
  click(form.querySelector('button[aria-label="Scheduled"]'));
  const panel = () => form.querySelector('#inline-task-schedule-popover') || form.querySelector('.quick-add-popover-schedule');
  type(window,panel().querySelector('input[type="text"]'),'2027-01-05');
  click([...panel().querySelectorAll('button')].find(button=>button.textContent.trim()==='Apply'));
  assert.equal(panel().querySelector('[data-calendar-day="2027-01-05"]').getAttribute('aria-pressed'),'true');
  click(panel().querySelector('button[aria-label="Time"]'));
  type(window,form.querySelector('[aria-label="Scheduled time"]'),'09:15');
  click(panel().querySelector('button[aria-label="Done with time"]'));
  assert.equal(submitted.length,0);
  click(panel().querySelector('button[aria-label="Done"]'));
  const title = form.querySelector('[aria-label="Task name"]');
  title.focus();
  await new Promise(resolve => window.requestAnimationFrame(resolve));
  assert.ok(document.activeElement===title,'delayed picker focus must respect a new text selection');
  assert.equal(submitted.length,0);
  click(form.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].title,'Read tomorrow #docs');
  assert.equal(submitted[0].data.scheduled_at,new Date(2027,0,5,9,15).toISOString());
  assert.equal(submitted[0].data.scheduled_has_time,true);
  assert.equal(submitted[0].data.due_date,null);
  assert.equal(submitted[0].data.subject_id,'subject');
  assert.equal(submitted[0].data.section_id,'section');
});

test('existing literal task titles do not acquire implicit dates, labels or recurrence on edit', (t) => {
  const window = setup(t);
  const document = window.document;
  const submitted = [];
  const title = 'Отчёт завтра #проект каждый день';
  mount(window, {record:{id:'literal-title',title,data:{due_date:'2027-01-10',labels:'original',repeat:'weekly'}},
    onSubmit:value=>submitted.push(value)});
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].title,title);
  assert.equal(submitted[0].data.due_date,'2027-01-10');
  assert.equal(submitted[0].data.labels,'original');
  assert.equal(submitted[0].data.repeat,'weekly');
  type(window,document.querySelector('#task-editor-title'),'Новый текст завтра #буквально');
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[1].title,'Новый текст завтра #буквально');
  assert.equal(submitted[1].data.due_date,'2027-01-10');
});

test('unsupported new recurrence blocks save but existing legacy recurrence remains editable', (t) => {
  const window=setup(t);
  const document=window.document;
  const submitted=[];
  mount(window,{record:{id:'legacy-repeat',title:'Legacy task',data:{repeat:'monthly'}},onSubmit:value=>submitted.push(value)});
  const save=document.querySelector('button[type="submit"]');
  assert.equal(save.disabled,false);
  click(save);
  assert.equal(submitted[0].data.repeat,'monthly');
  click(document.querySelector('button[aria-label="Repeat"]'));
  const repeat=document.querySelector('#quick-add-repeat-popover input');
  type(window,repeat,'every 0 days');
  assert.equal(save.disabled,true);
  assert.match(document.querySelector('[role="alert"]').textContent,/Unsupported recurrence/);
  type(window,repeat,'weekly');
  assert.equal(save.disabled,false);
  click(save);
  assert.equal(submitted[1].data.repeat,'weekly');
});

test('task scope options preserve compatible sections and explicit independent relations', (t) => {
  const window=setup(t);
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
  const open = label => click(document.querySelector('button[aria-label="' + label + '"]'));
  const select = (element, value) => {
    element.value = value;
    window.act(() => { element.dispatchEvent(new window.Event('change', {bubbles: true})); });
  };
  open('Project');
  click(document.querySelector('.task-preserve-links input'));
  const scopeSelects=document.querySelectorAll('#quick-add-project-popover select');
  select(scopeSelects[0],'p2');
  open('Section');
  let section=document.querySelector('#quick-add-section-popover select');
  assert.equal(section.value,'');
  assert.deepEqual([...section.options].map(option=>option.value),['','s2','a','u']);
  select(section,'a');
  open('Project');
  select(document.querySelectorAll('#quick-add-project-popover select')[0],'');
  open('Section');
  section=document.querySelector('#quick-add-section-popover select');
  assert.equal(section.value,'a');
  open('Project');
  select(document.querySelectorAll('#quick-add-project-popover select')[1],'a2');
  open('Section');
  section=document.querySelector('#quick-add-section-popover select');
  assert.equal(section.value,'');
  assert.deepEqual([...section.options].map(option=>option.value),['','b','u']);
  select(section,'b');
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].project_id,null);
  assert.equal(submitted[0].area_id,'a2');
  assert.equal(submitted[0].data.subject_id,'u1');
  assert.equal(submitted[0].data.section_id,'b');
});

test('smart quick add commits command preview and schedule as one task payload', (t) => {
  const window=setup(t);
  const document=window.document;
  const submitted=[];
  mount(window,{onSubmit:value=>submitted.push(value)});
  type(window,document.querySelector('#task-editor-title'),'Read notes 2090-01-10 p1 %study for 45m');
  assert.equal(document.querySelectorAll('.quick-add-highlight mark').length,4);
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].title,'Read notes');
  assert.equal(submitted[0].data.priority,'urgent');
  assert.equal(submitted[0].data.labels,'study');
  assert.equal(submitted[0].data.estimate_minutes,45);
  assert.ok(submitted[0].data.scheduled_at);
});

test('explicit destination suggestion and compatible section persist with range in one payload',(t) =>{
 const window=setup(t),document=window.document,submitted=[];
 mount(window,{
   defaults:{project_id:'old',area_id:'area',data:{section_id:'old-section',subject_id:'subject'}},
   projects:[{id:'old',title:'Old'},{id:'work',title:'Work Space'}],
   sections:[{id:'old-section',title:'Old Section',data:{scope_type:'project',scope_id:'old'}},
     {id:'next',title:'Next',data:{scope_type:'project',scope_id:'work'}}],
   onSubmit:value=>submitted.push(value)
 });
 const title=document.querySelector('#task-editor-title');
 type(window,title,'Review #project:Wo');
 const suggestion=[...document.querySelectorAll('[aria-label="Destination suggestions"] [role="option"]')].find(x=>x.textContent.trim()==='Work Space');
 assert.ok(suggestion);
 click(suggestion);
 assert.equal(title.value,'Review #project:"Work Space" ');
 type(window,title,title.value+'/Next 2090-01-10 09:00-10:30');
 assert.equal(document.querySelectorAll('.quick-add-highlight mark').length,3);
 click(document.querySelector('button[type="submit"]'));
 assert.equal(submitted[0].title,'Review');
 assert.equal(submitted[0].project_id,'work');
 assert.equal(submitted[0].area_id,'area');
 assert.equal(submitted[0].data.subject_id,'subject');
 assert.equal(submitted[0].data.section_id,'next');
 assert.equal(submitted[0].data.estimate_minutes,90);
});


test('long pasted task titles are not truncated and smart parsing still preserves literal text', (t) => {
  const window=setup(t);
  const document=window.document;
  const submitted=[];
  mount(window,{onSubmit:value=>submitted.push(value)});
  const textarea=document.querySelector('#task-editor-title');
  assert.equal(textarea.maxLength,-1);
  const title='Длинно'.repeat(1000);
  type(window,textarea,title+' 2090-01-10 p1');
  assert.equal(textarea.value,title+' 2090-01-10 p1');
  assert.equal(document.querySelectorAll('.quick-add-highlight mark').length,2);
  textarea.scrollTop=100;
  window.act(() => { textarea.dispatchEvent(new window.Event('scroll')); });
  assert.equal(document.querySelector('.quick-add-highlight').scrollTop,100);
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].title,title);
  assert.equal(submitted[0].data.priority,'urgent');
});

test('explicit task destinations replace previous scope, including before the first list write', (t) => {
  for (const list of [...taskLists,{id:null,title:'Inbox'}]) {
    const window=setup(t);
    const document=window.document;
    const submitted=[];
    mount(window,{
      record:{id:'scope-task',title:'Move',area_id:'a',project_id:'p',data:{subject_id:'subject',section_id:'section'}},
      projects:[{id:'p',title:'Project'}],
      sections:[{id:'section',data:{scope_type:'project',scope_id:'p'}}],
      catalog:{Area:[{id:'a',title:'Home'}]},
      onSubmit:value=>submitted.push(value)
    });
    click(document.querySelector('button[aria-label="Project"]'));
    assert.equal(document.querySelector('select[aria-label="Subject"]'),null);
    const target=[...document.querySelectorAll('.task-destinations button')].find(button=>button.textContent===list.title);
    click(target);
    assert.equal(target.getAttribute('aria-pressed'),'true');
    click(document.querySelector('button[type="submit"]'));
    assert.equal(submitted[0].project_id,null);
    assert.equal(submitted[0].area_id,list.id);
    assert.equal(submitted[0].data.subject_id,null);
    assert.equal(submitted[0].data.section_id,null);
  }
});

test('closed destination menus do not rebuild their catalogs while typing a task title', (t) => {
  const window = setup(t);
  const { document } = window;
  const reads = { project: 0, area: 0, section: 0 };
  let idReads = 0;
  const rows = (kind) =>
    Array.from({ length: 250 }, (_, index) => ({
      get id() {
        idReads++;
        return kind + index;
      },
      data: {},
      get title() {
        reads[kind]++;
        return kind + ' ' + index;
      },
    }));
  mount(window, {
    projects: rows('project'),
    sections: rows('section'),
    catalog: { Area: rows('area') },
  });
  const title = document.querySelector('#task-editor-title');
  for (const value of ['C', 'Call', 'Call tomorrow']) type(window, title, value);
  assert.deepEqual(reads, { project: 0, area: 0, section: 0 });
  assert.equal(idReads, 0);
  click(document.querySelector('button[aria-label="Project"]'));
  assert.equal(document.querySelectorAll('select[aria-label="Project"] option').length, 251);
  assert.equal(document.querySelectorAll('select[aria-label="Area"] option').length, 251);
  assert.ok(reads.project && reads.area);
  assert.equal(reads.section, 0);
  click(document.querySelector('button[aria-label="Section"]'));
  assert.equal(document.querySelectorAll('select[aria-label="Section"] option').length, 251);
  assert.ok(reads.section);
});

test('editing task labels preserves unfinished input and toggles only the chosen chip', (t) => {
  const window = setup(t);
  const { document } = window;
  const submitted = [];
  mount(window, {
    inline: true,
    desktopMode: true,
    record: { id: 'labels-edit', revision: 1, title: 'Review', data: { labels: 'work, test' } },
    taskRecords: [{ data: { labels: 'work, test, extra, work' } }],
    onSubmit: (value) => submitted.push(value),
  });
  const button = () => document.querySelector('button[aria-label="Labels"]');
  const draft = () => document.querySelector('input[placeholder="Add label"]');
  const chip = (label) =>
    [...document.querySelectorAll('.quick-add-chips button')].find(
      (item) => item.textContent === label,
    );
  click(button());
  assert.equal(document.querySelectorAll('.quick-add-chips button').length, 3);
  assert.equal(chip('work').getAttribute('aria-pressed'), 'true');
  click(chip('work'));
  assert.equal(chip('work').getAttribute('aria-pressed'), 'false');
  click(chip('extra'));
  type(window, draft(), 'custom');
  click(button());
  assert.equal(draft(), null);
  click(button());
  assert.equal(draft().value, 'custom');
  window.act(() => {
    draft().dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  });
  assert.equal(draft().value, '');
  assert.equal(submitted.length, 0);
  click(document.querySelector('button[type="submit"]'));
  assert.equal(submitted[0].data.labels, 'test, extra, custom');
});
