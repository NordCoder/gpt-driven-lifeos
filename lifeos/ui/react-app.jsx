import React, {useContext, createContext, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import TaskEditor, {clearTaskDraft} from './task-editor.jsx';
import StudyAccordion from './study-accordion.jsx';
import WeekView from './week-view.jsx';
import {greeting,overviewTasks} from './overview.mjs';
import {SUBJECT_FIELDS} from './presets.mjs';
import {House, CalendarDays, CircleCheck, CalendarRange, Sun, Columns3, CheckCircle2, History, Inbox, Layers2, FolderKanban, BookOpen, Wallet, Grid2X2, Cable, Sparkles, Search, Ellipsis, Plus, ChevronRight} from 'lucide-react';
import {DndContext, PointerSensor, useSensor, useSensors, useDraggable, useDroppable} from '@dnd-kit/core';
import {calendarBounds,localDate as dateKey,moneyFormat,majorToMinor,minorToMajorInput} from './config.mjs';

const PendingContext=createContext(new Set());
const SectionsContext=createContext({sections:[],scope:{scope_type:'global'},change:()=>{}});
const nav=[
  ['home','Overview','home'],['today','Today','today'],['tasks','Tasks','tasks'],['calendar','Calendar','calendar'],['week','Week','week'],['inbox','Inbox','inbox'],['areas','Areas','areas'],
  ['projects','Projects','projects'],['journal','Journal','journal']
];
const labels={description:'Description',notes:'Notes',status:'Status',priority:'Priority',due_date:'Due date',scheduled_at:'Scheduled',completed_at:'Completed',estimate_minutes:'Estimate (min)',repeat:'Repeat',section:'Section',target_date:'Target date',progress:'Progress',date:'Date',body:'Body',amount_minor:'Amount (minor units)',currency:'Currency',category:'Category',value:'Value',unit:'Unit',start:'Start',end:'End',week_start:'Week start',goal_id:'Goal',routine_id:'Routine',parent_id:'Parent task',subject_id:'Subject',labels:'Labels',source:'Source',source_ref:'Source reference',period:'Period',period_start:'Period start',period_end:'Period end',cadence:'Cadence',next_date:'Next date',provider:'Provider',external_key:'External key',target_id:'LifeOS record',stream:'Stream',checkpoint:'Checkpoint',intent_key:'Intent key',action:'Action',plan_id:'Plan',workflow:'Workflow',slot:'Slot',scope:'Scope',summary:'Summary',finished_at:'Finished at',routine_date:'Routine date',drive_file_id:'Drive file ID',role:'Role'};
const kindLabels={Area:'Areas',Goal:'Goals',Project:'Projects',Task:'Tasks',DailyPlan:'Daily plans',WeeklyPlan:'Weekly plans',JournalEntry:'Journal',Expense:'Expenses',Income:'Income',Metric:'Metrics',Review:'Reviews',Decision:'Decisions',Capture:'Inbox',Event:'Events',Collection:'Collections',CollectionRecord:'Rows',WorkspacePage:'Pages',ContextDocument:'Context documents',ExternalReference:'External references',IntegrationState:'Integration states',IntegrationOperation:'Integration operations',AutomationRun:'Automation runs'};
const kindForView={week:'Task',inbox:'Capture',today:'Task',tasks:'Task',projects:'Project',journal:'JournalEntry',finance:'Expense',integrations:'ExternalReference',automations:'AutomationRun'};
const moneyKinds=new Set(['Expense','Income']);
const api=async(op,args={})=>{let response,json;try{response=await fetch('/api/lifeos/v1/'+op,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},body:JSON.stringify(args)});json=await response.json()}catch{throw Object.assign(Error('Network unavailable'),{code:'NETWORK_UNKNOWN'})}if(json.status!=='ok')throw Object.assign(Error(json.error?.code||'Request failed'),json.error);return json};
const mutationKey=()=>`ui_${crypto.randomUUID().replaceAll('-','')}`;
const localDate=()=>calendarBounds().today;
const weekDates=()=>{const {weekStart}=calendarBounds();return Array.from({length:7},(_,i)=>{const date=new Date(weekStart+'T12:00:00');date.setDate(date.getDate()+i);return date})};
const taskDay=(task,days)=>[task.data.scheduled_at,task.data.due_date].map(dateKey).find(key=>days.includes(key));
const display=(value)=>{if(value==null||value==='')return '—';if(Array.isArray(value))return value.join(', ');if(typeof value==='boolean')return value?'Yes':'No';if(typeof value==='number')return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value);return String(value)};
const statusText=(value)=>String(value??'').replaceAll('_',' ');
function nextRepeatDate(record){
  const repeat=String(record.data?.repeat||'').trim().toLowerCase();if(!repeat)return null;
  const scheduled=record.data?.due_date||dateKey(record.data?.scheduled_at)||localDate();const base=scheduled<localDate()?localDate():scheduled;const d=new Date(base+'T12:00:00');
  if(/^(daily|every day|ежедневно|каждый день)$/.test(repeat))d.setDate(d.getDate()+1);
  else if(/^(weekly|every week|еженедельно|каждую неделю)$/.test(repeat))d.setDate(d.getDate()+7);
  else {const day=Object.entries(russianWeekdays).find(([name])=>repeat.includes(name))?.[1];if(day===undefined)return undefined;d.setDate(d.getDate()+((day-d.getDay()+7)%7||7));}
  return dateKey(d.toISOString());
}
async function readAll(source){let cursor=null,items=[];do{const result=await api('list',{...source,full:true,limit:Math.min(50,250-items.length),cursor});items.push(...result.items);cursor=result.next_cursor}while(cursor&&items.length<250);return {items,partial:Boolean(cursor)}}

const icons={home:House,today:Sun,tasks:CircleCheck,calendar:CalendarDays,week:Columns3,completed:CheckCircle2,activity:History,inbox:Inbox,areas:Layers2,projects:FolderKanban,journal:BookOpen,finance:Wallet,collections:Grid2X2,integrations:Cable,automations:Sparkles,search:Search,more:Ellipsis,plus:Plus};
function Icon({name,children}){const Glyph=icons[name||children]||Ellipsis;return <span className="icon" aria-hidden="true"><Glyph size={18} strokeWidth={1.7}/></span>}

function SidebarDate(){const [now,setNow]=useState(()=>new Date());useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),60000);return()=>clearInterval(timer)},[]);return <div className="sidebar-date"><span>{now.toLocaleDateString(undefined,{weekday:'long'})}</span><time dateTime={dateKey(now.toISOString())}>{now.toLocaleDateString(undefined,{day:'numeric',month:'long'})}</time></div>}
function Sidebar({active,setActive}){const [more,setMore]=useState(false);const extra=[['completed','Completed','completed'],['activity','Activity','activity'],['collections','Collections','collections'],['integrations','Integrations','integrations'],['automations','Automations','automations']];return <aside className="sidebar"><div className="brand"><strong>LifeOS</strong></div><nav aria-label="Workspace">{nav.map(([id,label,icon])=><button key={id} className={active===id?'nav-item active':'nav-item'} aria-current={active===id?'page':undefined} onClick={()=>setActive(id)}><Icon name={icon}/><span>{label}</span></button>)}<button className={'nav-item'+(more?' active':'')} aria-expanded={more} onClick={()=>setMore(!more)}><Icon name="more"/><span>More</span></button>{more&&<div className="sidebar-more" role="menu">{extra.map(([id,label,icon])=><button key={id} role="menuitem" onClick={()=>{setMore(false);setActive(id)}}><Icon name={icon}/>{label}</button>)}<a role="menuitem" href="/lifeos/workspace#records"><Icon name="more"/>Advanced views</a></div>}</nav><SidebarDate/></aside>}

function MobileNav({active,setActive,onAdd}){const mobileItems=nav.filter(([id])=>['home','today','tasks','areas'].includes(id));return <nav className="mobile-nav" aria-label="Primary navigation">{mobileItems.map(([id,label,icon])=><button key={id} className={active===id?'active':''} onClick={()=>setActive(id)}><Icon name={icon}/><small>{label}</small></button>)}<button className="mobile-add" aria-label="Add record" onClick={onAdd}><Icon name="plus"/></button></nav>}
function Header({active,onAdd,query,setQuery}){let title=active==='home'?'Overview':nav.find(item=>item[0]===active)?.[1]||({completed:'Completed',activity:'Activity',collections:'Collections',integrations:'Integrations',automations:'Automations',area:'Area',subject:'Subject',collection:'Collection',project:'Project'}[active.split(':')[0]]||'Workspace');return <header className="header"><div><h1>{title}</h1></div><div className="header-actions"><label className="search"><Icon name="search"/><input aria-label="Search workspace" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search workspace"/></label><button className="add" aria-label="Add record" onClick={onAdd}><Icon name="plus"/></button></div></header>}
function AddMenu({onSelect,onClose}){const options=[['Task','Task','A focused item with a date, status, labels and subtasks.'],['Capture','Inbox','A thought to process later.'],['Event','Event','A time-bound item for your calendar.'],['JournalEntry','Journal entry','A note or reflection.'],['Project','Project','A container for related tasks.'],['Expense','Expense','A manual money entry.'],['Area','Area','A lasting part of your life, such as study or finance.'],['Collection','Collection','A custom table for structured information.']];return <div className="modal-backdrop" onClick={onClose}><div className="add-menu" onClick={event=>event.stopPropagation()}><button className="modal-close" aria-label="Close" onClick={onClose}>×</button><span className="kicker">CREATE</span><h2>What would you like to add?</h2><div className="add-options">{options.map(([kind,title,detail])=><button key={kind} onClick={()=>onSelect(kind)}><span className="add-option-icon">+</span><span><b>{title}</b><small>{detail}</small></span><strong>↗</strong></button>)}</div></div></div>}
function Stat({label,value,detail,accent}){return <div className="stat"><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className={accent?'stat-detail accent':'stat-detail'}>{detail}</div></div>}
function Button({children,onClick,kind=''}){return <button className={kind} onClick={onClick}>{children}</button>}
function Empty({title='Nothing here yet',detail='Create a record to start building this space.',onAdd}){return <div className="empty-view"><h2>{title}</h2><p>{detail}</p>{onAdd&&<button className="add" onClick={onAdd}><span>+</span> Create record</button>}</div>}


function Dashboard({records,onAdd,onOpen,onComplete,partial}){const today=localDate(),{overdue,due}=overviewTasks(records.Task||[],today,dateKey);return <div className="overview"><section className="overview-greeting"><h2>{greeting()}</h2></section><section className="overview-tasks"><div className="overview-heading"><div><span className="kicker">YOUR FOCUS</span><h2>Today</h2></div><button className="text-button" onClick={()=>onOpen('tasks')}>All tasks →</button></div>{partial.Task&&<p className="warning">Only the first 250 tasks are shown.</p>}{overdue.length>0&&<><h3 className="overview-overdue">Overdue</h3>{overdue.map(task=><TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete}/>)}</>}{due.length>0&&<>{overdue.length>0&&<h3>Today</h3>}{due.map(task=><TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete}/>)}</>}{!overdue.length&&!due.length&&<p className="overview-empty">Nothing scheduled for today.</p>}<button className="section-add" onClick={()=>onAdd('Task',{data:{due_date:today}})}><Icon name="plus"/> Add task</button></section></div>}

const isTaskDone=record=>['done','completed'].includes(String(record?.data?.status||'').toLowerCase());
const dueTone=value=>{
  if(!value)return 'none';
  const date=new Date(value+'T12:00:00');
  if(Number.isNaN(date.getTime()))return 'none';
  const today=new Date();today.setHours(12,0,0,0);
  const days=Math.round((date-today)/86400000);
  if(days<0)return 'overdue';
  if(days===0)return 'today';
  if(days<=2)return 'soon';
  return 'far';
};
function TaskRow({record,onOpen,onComplete,onAddSubtask}){const pending=useContext(PendingContext).has(record.id);const complete=isTaskDone(record);const due=record.data?.due_date||record.data?.scheduled_at?.slice(0,10);return <div className={'task'+(record.data?.parent_id?' subtask':'')+(complete?' is-complete':'')}>
  <button className="check" aria-label={complete?`Reopen ${record.title}`:`Complete ${record.title}`} disabled={!onComplete||pending} aria-busy={pending||undefined} onClick={()=>onComplete?.(record)}>{complete?'✓':''}</button>
  <button className="task-copy" onClick={()=>onOpen('Task',record)}><b>{record.title}</b><span className={'task-date task-date-'+dueTone(due)}>{dueLabel(due)}</span></button>
  <span className={'pill status-pill status-'+statusClass(record.data?.status)}>{statusText(record.data?.status||'todo')}</span>
  <span className={'priority '+(record.data?.priority||'normal')}>{record.data?.priority||'normal'}</span>
  {record.data?.repeat&&<span className="task-repeat" title={`Repeats ${record.data.repeat}`}>↻ {record.data.repeat}</span>}
  {record.data?.labels&&<span className="task-tag">#{String(record.data.labels).split(',')[0].trim()}</span>}
  {onAddSubtask&&<button className="subtask-add" aria-label={`Add subtask to ${record.title}`} onClick={event=>{event.stopPropagation();onAddSubtask(record)}}>+</button>}
</div>}
function Agenda({events,tasks,onOpen}){
  const [day,setDay]=useState(localDate);
  const dates=weekDates();
  const shownEvents=events.filter(record=>dateKey(record.data.start)===day);
  const shownTasks=tasks.filter(record=>record.data.due_date===day);
  return <section className="panel agenda">
    <div className="panel-head"><div><span className="kicker">UP NEXT</span><h2>Your week in motion</h2></div>
      <button className="text-button" onClick={()=>onOpen('calendar')}>Open calendar →</button></div>
    <div className="week">
      <div className="week-label">{new Date(day+'T12:00').toLocaleDateString('en-US',{month:'short'})}</div>
      {dates.map(date=>{const key=dateKey(date.toISOString());return <button key={key} type="button" className={'day'+(key===day?' selected':'')} aria-pressed={key===day} onClick={()=>setDay(key)}>
        <small>{date.toLocaleDateString('en-US',{weekday:'short'})}</small><b>{date.getDate()}</b>
      </button>})}
    </div>
    {[...shownEvents,...shownTasks].map(record=><button className="event" key={record.id} onClick={()=>onOpen(record.kind,record)}>
      <span className={'event-dot '+(record.kind==='Event'?'blue':'violet')}/><span><b>{record.title}</b><small>{record.kind==='Event'?new Date(record.data.start).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'Deadline'}</small></span>
    </button>)}
    {!shownEvents.length&&!shownTasks.length&&<p className="empty-line">Nothing scheduled for this day.</p>}
  </section>;
}

const dueLabel=value=>{if(!value)return 'No due date';const date=new Date(value+'T12:00:00');if(Number.isNaN(date.getTime()))return value;const today=new Date();today.setHours(12,0,0,0);const days=Math.round((date-today)/86400000);if(days<0)return `Overdue · ${Math.abs(days)}d`;if(days===0)return 'Today';if(days===1)return 'Tomorrow';if(days<7)return date.toLocaleDateString('en-US',{weekday:'long'});return date.toLocaleDateString('en-US',{day:'numeric',month:'short'})};
const statusClass=value=>String(value||'todo').toLowerCase().replace(/[^a-z0-9]+/g,'-');
function taskSection(record){
  const value=record.data?.due_date||dateKey(record.data?.scheduled_at);
  if(!value)return {key:'no-date',title:'No date',detail:'Tasks without a deadline',date:null};
  const date=new Date(value+'T12:00:00');const today=new Date();today.setHours(12,0,0,0);const days=Math.round((date-today)/86400000);
  if(days<0)return {key:'overdue',title:'Overdue',detail:'Needs attention',date:null};
  if(days===0)return {key:'today',title:'Today',detail:'Focus for now',date:value};
  if(days===1)return {key:'tomorrow',title:'Tomorrow',detail:'Next up',date:value};
  if(days<7)return {key:value,title:date.toLocaleDateString('en-US',{weekday:'long'}),detail:date.toLocaleDateString('en-US',{month:'short',day:'numeric'}),date:value};
  return {key:'upcoming',title:'Upcoming',detail:'Later this week and beyond',date:null};
}
function TaskListView({records,onOpen,onAdd,onComplete,query}){
  const [filter,setFilter]=useState('all'),[collapsed,setCollapsed]=useState({}),[folded,setFolded]=useState({}),[form,setForm]=useState(null),[sectionError,setSectionError]=useState(''),[saving,setSaving]=useState(false);
  const {sections:allSections,scope,change}=useContext(SectionsContext);
  const sections=allSections.filter(section=>section.data.scope_type===scope.scope_type&&(section.data.scope_id||null)===(scope.scope_id||null)).sort((a,b)=>(a.data.position||0)-(b.data.position||0)||a.title.localeCompare(b.title));
  const all=(records.Task||[]).filter(record=>!isTaskDone(record)&&record.data?.status!=='cancelled');const normalized=(query||'').toLocaleLowerCase();
  const statuses=[...new Set(all.map(record=>record.data?.status).filter(Boolean))];
  const filtered=all.filter(record=>(record.title.toLocaleLowerCase().includes(normalized)||Object.values(record.data||{}).some(value=>String(value).toLocaleLowerCase().includes(normalized)))&&(filter==='all'||record.data?.status===filter));
  const grouped=new Map(sections.map(section=>[section.id,{key:section.id,title:section.title,record:section,rows:[]} ]));
  const visibleById=new Map(filtered.map(task=>[task.id,task]));for(const task of filtered){let root=task;const seen=new Set([task.id]);while(root.data?.parent_id&&visibleById.has(root.data.parent_id)&&!seen.has(root.data.parent_id)){root=visibleById.get(root.data.parent_id);seen.add(root.id)}const section=grouped.get(root.data?.section_id);const key=section?.key||(root.data?.section?'legacy:'+root.data.section:'unsectioned');if(!grouped.has(key))grouped.set(key,{key,title:key==='unsectioned'?'Tasks':root.data.section,rows:[]});grouped.get(key).rows.push(task)}
  const saveSection=async event=>{event.preventDefault();if(!form?.title.trim()||saving)return;setSaving(true);setSectionError('');try{await change(form.record?'rename':'create',{record:form.record,title:form.title.trim(),scope,position:sections.length?Math.max(...sections.map(s=>s.data.position||0))+1:0});setForm(null)}catch(error){setSectionError(error.code||error.message||'Could not save section')}finally{setSaving(false)}};
  const addChild=parent=>onAdd('Task',{...(parent.area_id?{area_id:parent.area_id}:{}),...(parent.project_id?{project_id:parent.project_id}:{}),data:{parent_id:parent.id,...(parent.data?.subject_id?{subject_id:parent.data.subject_id}:{}),...(parent.data?.section_id?{section_id:parent.data.section_id}:{}),...(parent.data?.section?{section:parent.data.section}:{})}});
  const tree=rows=>{const byParent=new Map();const ids=new Set(rows.map(r=>r.id));for(const row of rows){const parent=ids.has(row.data?.parent_id)?row.data.parent_id:null;if(!byParent.has(parent))byParent.set(parent,[]);byParent.get(parent).push(row)}const render=(parent,ancestors=new Set())=>(byParent.get(parent)||[]).filter(row=>!ancestors.has(row.id)).map(row=>{const children=byParent.get(row.id)||[];const isFolded=Boolean(folded[row.id]);return <div className="task-tree" key={row.id}><div className="task-tree-line"><button className={'task-tree-toggle'+(!children.length?' empty':'')} aria-label={`${isFolded?'Expand':'Collapse'} subtasks of ${row.title}`} aria-expanded={!isFolded} tabIndex={children.length?0:-1} onClick={()=>setFolded(value=>({...value,[row.id]:!value[row.id]}))}>{isFolded?'›':'⌄'}</button><TaskRow record={row} onOpen={onOpen} onComplete={onComplete} onAddSubtask={addChild}/></div>{children.length>0&&!isFolded&&<div className="task-tree-children">{render(row.id,new Set([...ancestors,row.id]))}</div>}</div>});const roots=render(null);const rendered=new Set();const walk=id=>{if(rendered.has(id))return;rendered.add(id);for(const row of byParent.get(id)||[])walk(row.id)};for(const row of byParent.get(null)||[])walk(row.id);return <>{roots}{rows.filter(row=>!rendered.has(row.id)).map(row=><div className="task-tree-line" key={row.id}><TaskRow record={row} onOpen={onOpen} onComplete={onComplete} onAddSubtask={addChild}/></div>)}</>};
  return <section className="data-view task-list-view"><div className="view-toolbar"><div><span className="kicker">TASKS</span><h2>{filtered.length} {filtered.length===1?'task':'tasks'}</h2></div><div className="toolbar-actions">{statuses.length>0&&<select value={filter} onChange={event=>setFilter(event.target.value)} aria-label="Filter by status"><option value="all">All statuses</option>{statuses.map(status=><option key={status} value={status}>{statusText(status)}</option>)}</select>}<button className="cancel" onClick={()=>{setSectionError('');setForm({title:''})}}>Add section</button><button className="add" onClick={()=>onAdd('Task')}><Icon name="plus"/>New task</button></div></div>
    {form&&<form className="section-form" onSubmit={saveSection}><label className="sr-only" htmlFor="section-title">Section name</label><input id="section-title" autoFocus maxLength={100} value={form.title} onChange={event=>setForm({...form,title:event.target.value})} placeholder="Section name"/><button className="add" disabled={saving}>Save</button><button type="button" className="cancel" onClick={()=>setForm(null)}>Cancel</button></form>}{sectionError&&<p className="form-error" role="alert">{sectionError}</p>}
    {[...grouped.values()].length?<div className="task-sections">{[...grouped.values()].map((section,index)=>{const isCollapsed=Boolean(collapsed[section.key]);return <section className="task-section" key={section.key}><div className="section-header-row"><button className="section-head" aria-expanded={!isCollapsed} onClick={()=>setCollapsed(value=>({...value,[section.key]:!value[section.key]}))}><span className={'section-chevron'+(isCollapsed?' collapsed':'')}><ChevronRight size={17}/></span><span className="section-title"><b>{section.title}</b></span><span className="section-count">{section.rows.length}</span></button>{section.key.startsWith('legacy:')&&<div className="section-tools"><button onClick={()=>void change('convert',{title:section.title,tasks:section.rows,scope,sections}).catch(()=>{})}>Save section</button></div>}{section.record&&<div className="section-tools"><button aria-label={`Rename ${section.title}`} onClick={()=>setForm({record:section.record,title:section.title})}>Edit</button><button aria-label={`Move ${section.title} up`} disabled={sections.indexOf(section.record)===0} onClick={()=>void change('move',{record:section.record,direction:-1,sections}).catch(()=>{})}>↑</button><button aria-label={`Move ${section.title} down`} disabled={sections.indexOf(section.record)===sections.length-1} onClick={()=>void change('move',{record:section.record,direction:1,sections}).catch(()=>{})}>↓</button></div>}</div>{!isCollapsed&&<div className="section-rows">{tree(section.rows)}</div>}<button className="section-add" onClick={()=>onAdd('Task',{data:section.record?{section_id:section.record.id}:section.key.startsWith('legacy:')?{section:section.title}:{}})}><Icon name="plus"/> Add task</button></section>})}</div>:<Empty title={query?'No matches':'Nothing here yet'} detail={query?'Try a different search.':'Create a task or add a section.'} onAdd={()=>onAdd('Task')}/>}</section>;
}
function RecordTableView({kind,records,onOpen,onAdd,onComplete,query}){const [filter,setFilter]=useState('all');const all=(records[kind]||[]).filter(record=>kind!=='Capture'||record.data.status!=='processed');const normalized=query.toLocaleLowerCase();const filtered=all.filter(record=>{const matches=record.title.toLocaleLowerCase().includes(normalized)||Object.values(record.data||{}).some(value=>String(value).toLocaleLowerCase().includes(normalized));const status=filter==='all'||record.data?.status===filter;return matches&&status});const statuses=[...new Set(all.map(record=>record.data?.status).filter(Boolean))];return <section className="data-view"><div className="view-toolbar"><div><span className="kicker">{kindLabels[kind]||kind}</span><h2>{filtered.length} records</h2></div><div className="toolbar-actions">{statuses.length>0&&<select value={filter} onChange={event=>setFilter(event.target.value)} aria-label="Filter by status"><option value="all">All statuses</option>{statuses.map(status=><option key={status} value={status}>{statusText(status)}</option>)}</select>}<button className="add" onClick={()=>onAdd(kind)}><Icon name="plus"/> New {kindLabels[kind]?.replace(/s$/,'').toLowerCase()||'record'}</button></div></div>{filtered.length?<div className="records-table"><div className="table-head"><span>Record</span><span>Status</span><span>Details</span><span/></div>{filtered.map(record=><div className="record-row" key={record.id}><button className="record-title" onClick={()=>onOpen(kind,record)}><b>{record.title}</b><small>{record.data?.parent_id?'Subtask · ':''}{record.id}</small></button><span className={'pill status-pill status-'+statusClass(record.data?.status)}>{statusText(record.data?.status||'active')}</span><span className="record-detail">{summary(record,kind)}</span>{kind==='Task'&&!isTaskDone(record)&&<><button className="mini-check" aria-label={`Complete ${record.title}`} onClick={()=>onComplete(record)}>✓</button><button className="subtask-add" aria-label={`Add subtask to ${record.title}`} onClick={()=>onAdd(kind,{data:{parent_id:record.id}})}>+</button></>}{kind!=='Task'&&<button className="row-arrow" aria-label={`Open ${record.title}`} onClick={()=>onOpen(kind,record)}>↗</button>}</div>)}</div>:<Empty title={query?'No matches':'Nothing here yet'} detail={query?'Try a different search.':'Create a record to start building this space.'} onAdd={()=>onAdd(kind)}/>}</section>}
function DataView(props){return props.kind==='Task'?<TaskListView {...props}/>:<RecordTableView {...props}/>}
function MultiKindView({kinds,records,onOpen,onAdd,query,title}){const rows=kinds.flatMap(kind=>(records[kind]||[]).map(record=>({...record,displayKind:kind}))).filter(record=>record.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())||Object.values(record.data||{}).some(value=>String(value).toLocaleLowerCase().includes(query.toLocaleLowerCase())));return <section className="data-view"><div className="view-toolbar"><div><span className="kicker">{title.toUpperCase()}</span><h2>{rows.length} records</h2></div><button className="add" onClick={()=>onAdd(kinds[0])}><span>+</span> New record</button></div>{rows.length?<div className="records-table"><div className="table-head"><span>Record</span><span>Type</span><span>Details</span><span/></div>{rows.map(record=><div className="record-row" key={record.id}><button className="record-title" onClick={()=>onOpen(record.displayKind,record)}><b>{record.title}</b><small>{record.id}</small></button><span className="pill">{kindLabels[record.displayKind]||record.displayKind}</span><span className="record-detail">{summary(record,record.displayKind)}</span><button className="row-arrow" aria-label={`Open ${record.title}`} onClick={()=>onOpen(record.displayKind,record)}>↗</button></div>)}</div>:<Empty title={`No ${title.toLowerCase()} yet`} detail="Create a record to start building this space." onAdd={()=>onAdd(kinds[0])}/>}</section>}
function summary(record,kind){const data=record.data||{};if(kind==='Task')return data.due_date?`Due ${data.due_date}`:(data.scheduled_at||'No due date');if(kind==='Project')return data.progress!=null?`${data.progress}% progress`:(data.target_date||'No target date');if(kind==='JournalEntry'||kind==='Review'||kind==='Decision'||kind==='Capture')return String(data.body||'').slice(0,90)||'No text';if(moneyKinds.has(kind))return moneyFormat(data.amount_minor,data.currency);if(kind==='Event')return data.start||'No start time';if(kind==='AutomationRun')return `${statusText(data.workflow||'')} · ${statusText(data.slot||'')}`;return Object.values(data).filter(x=>typeof x==='string').slice(0,2).join(' · ')||'No details'}

function InboxView({records,onOpen,onAdd,query}){const captures=(records.Capture||[]).filter(item=>item.data?.status!=='processed'&&(item.title+' '+(item.data?.body||'')).toLocaleLowerCase().includes((query||'').toLocaleLowerCase()));return <section className="task-list-view"><div className="view-toolbar"><div><span className="kicker">INBOX</span><h2>{captures.length} {captures.length===1?'item':'items'}</h2></div><button className="add" onClick={()=>onAdd('Capture')}><Icon name="plus"/>New capture</button></div>{captures.length?<div className="inbox-list">{captures.map(item=><div className="task inbox-row" key={item.id}><Icon name="inbox"/><button className="task-copy" onClick={()=>onOpen('Capture',item)}><b>{item.title}</b>{item.data?.body&&<span>{item.data.body}</span>}</button><button className="text-button" onClick={()=>onOpen('Capture',item)}>Open</button></div>)}</div>:<Empty title={query?'No matches':'Your inbox is clear'} detail={query?'Try a different search.':'Capture a thought when you need to.'} onAdd={()=>onAdd('Capture')}/>}</section>}

function CalendarView({records,onOpen,onAdd,loading=false}){
  const [offset,setOffset]=useState(0),[mode,setMode]=useState('events');
  const now=new Date(),month=new Date(now.getFullYear(),now.getMonth()+offset,1,12);
  const start=new Date(month);start.setDate(1-(month.getDay()+6)%7);
  const PendingContext=createContext(new Set());
const SectionsContext=createContext({sections:[],scope:{scope_type:'global'},change:()=>{}});
const dateLabel=month.toLocaleDateString('en-US',{month:'long',year:'numeric'});
  const data=mode==='events'?records.Event??[]:records.Task??[];
  const byDay=new Map();
  for(const record of data){
    const key=mode==='events'?dateKey(record.data.start):record.data.due_date;
    if(!key)continue;
    if(!byDay.has(key))byDay.set(key,[]);
    byDay.get(key).push(record);
  }
  return <section className="calendar-view" aria-busy={loading||undefined}>{loading&&<p className="calendar-loading" role="status">Loading calendar…</p>}
    <div className="view-toolbar">
      <div className="toolbar-actions" role="group" aria-label="Calendar view">
        <button className="cancel" aria-pressed={mode==='events'} onClick={()=>setMode('events')}>Events</button>
        <button className="cancel" aria-pressed={mode==='deadlines'} onClick={()=>setMode('deadlines')}>Deadlines</button>
      </div>
      <div className="toolbar-actions">
        <button className="cancel" aria-label="Previous month" onClick={()=>setOffset(offset-1)}>‹</button>
        <h2>{dateLabel}</h2>
        <button className="cancel" aria-label="Next month" onClick={()=>setOffset(offset+1)}>›</button>
        <button className="add" aria-label={mode==='events'?'Add event':'Add task'} onClick={()=>onAdd(mode==='events'?'Event':'Task')}>+</button>
      </div>
    </div>
    <div className="month-scroll"><div className="month-grid">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><strong key={day}>{day}</strong>)}
      {Array.from({length:42},(_,i)=>{
        const date=new Date(start);date.setDate(start.getDate()+i);const key=dateKey(date.toISOString());
        return <div key={key} className={'month-day'+(date.getMonth()!==month.getMonth()?' outside':'')+(key===localDate()?' current':'')}>
          <time dateTime={key}>{date.getDate()}</time>
          {(byDay.get(key)??[]).map(record=><button key={record.id} onClick={()=>onOpen(record.kind,record)}>{record.title}</button>)}
        </div>;
      })}
    </div></div>
  </section>;
}
function CollectionView({collections,onOpen,onAdd}){return <section className="collection-view"><div className="view-toolbar"><div><span className="kicker">CUSTOM TABLES</span><h2>{collections.length} collections</h2></div><button className="add" onClick={()=>onAdd('Collection')}><span>+</span> New collection</button></div>{collections.length?<div className="collection-grid">{collections.map(collection=><button className="collection-card" key={collection.id} onClick={()=>onOpen('Collection',collection)}><span className="collection-icon">▦</span><b>{collection.title}</b><small>{collection.data?.fields?.length||0} fields · Open table ↗</small></button>)}</div>:<Empty title="Make a table your own" detail="Create a collection for anything you want to track." onAdd={()=>onAdd('Collection')}/>}</section>}
function AreasView({areas,onOpen,onAdd}){return <section className="collection-view"><div className="view-toolbar"><div><span className="kicker">AREAS</span><h2>{areas.length} areas</h2></div><button className="add" onClick={()=>onAdd('Area')}><span>+</span> New area</button></div>{areas.length?<div className="collection-grid">{areas.map(area=><button className="collection-card area-card" key={area.id} onClick={()=>onOpen('Area',area)}><span className="collection-icon">◫</span><b>{area.title}</b><small>{statusText(area.data?.status||'active')} · Open area ↗</small></button>)}</div>:<Empty title="Shape your workspace" detail="Areas keep long-running parts of life together." onAdd={()=>onAdd('Area')}/>}</section>}
function SubjectCards({subjects,onOpen,onAdd}){return <div className="subject-grid">{subjects.length?subjects.map(subject=><button className="subject-card" key={subject.id} onClick={()=>onOpen('CollectionRecord',subject)}><span className="subject-card-mark">◌</span><span className="subject-card-copy"><b>{subject.title}</b><small>{subject.data?.status||'Active'} · Tasks and notes ↗</small></span><span className="subject-card-arrow">→</span></button>):<Empty title="Add your first subject" detail="Each subject becomes a focused list for tasks and notes." onAdd={()=>onAdd('CollectionRecord')}/>}</div>}
function AreaDetail({area,subjects,records,onOpen,onEditSubject,onAdd,onComplete,partial,pending,onSubjectToggle,subjectLoading}){const study=/^(уч[её]ба|study)$/iu.test(area?.title?.trim()||'');return <section className="area-detail"><div className="view-toolbar"><div><span className="kicker">AREA</span><h2>{area?.title||'Area'}</h2><p className="view-description">{area?.data?.description||'A focused space for related work.'}</p></div><button className="add" onClick={()=>onAdd('Task',{area_id:area.id})}><span>+</span> New task</button></div>{study?<><div className="section-heading"><span className="kicker">SUBJECTS</span><h3>Subjects</h3></div><StudyAccordion subjects={subjects} tasks={records.Task||[]} notes={records.JournalEntry||[]} onOpen={onOpen} onEditSubject={onEditSubject} onAdd={onAdd} onComplete={onComplete} partial={partial} pending={pending} onToggle={onSubjectToggle} loading={subjectLoading}/></>:/^(финансы|finance)$/iu.test(area?.title?.trim()||'')?<MultiKindView title="Finance" kinds={['Expense','Income']} records={records} onOpen={onOpen} onAdd={kind=>onAdd(kind,{area_id:area.id})} query=""/>:<DataView kind="Task" records={records} onOpen={onOpen} onAdd={(kind,defaults={})=>onAdd(kind,{...defaults,area_id:area.id})} onComplete={onComplete} query=""/>}</section>}
function SubjectView({subject,records,onOpen,onAdd,onComplete,query}){const tasks=(records.Task||[]).filter(record=>record.data?.subject_id===subject?.id);const notes=(records.JournalEntry||[]).filter(record=>record.data?.subject_id===subject?.id);return <section className="subject-view"><div className="view-toolbar"><div><span className="kicker">SUBJECT</span><h2>{subject?.title||'Subject'}</h2><p className="view-description">Tasks, notes and the next useful step in one place.</p></div><button className="add" onClick={()=>onAdd('Task',{data:{subject_id:subject.id}})}><span>+</span> New task</button></div><div className="subject-columns"><div className="subject-column"><div className="section-heading"><span className="kicker">TASKS</span><h3>{tasks.length} tasks</h3></div><DataView kind="Task" records={{Task:tasks}} onOpen={onOpen} onAdd={(kind,defaults={})=>onAdd(kind,{...defaults,data:{...defaults.data,subject_id:subject.id}})} onComplete={onComplete} query={query}/></div><div className="subject-column"><div className="section-heading"><span className="kicker">NOTES</span><h3>{notes.length} notes</h3></div><DataView kind="JournalEntry" records={{JournalEntry:notes}} onOpen={onOpen} onAdd={(kind,defaults={})=>onAdd(kind,{...defaults,data:{...defaults.data,subject_id:subject.id}})} onComplete={onComplete} query={query}/></div></div></section>}
function ProjectView({project,records,onOpen,onAdd,onComplete,query}){const tasks=records.Task||[];const openTasks=tasks.filter(task=>!['done','cancelled'].includes(task.data?.status));const done=tasks.length-openTasks.length;const progress=project?.data?.progress??(tasks.length?Math.round(done/tasks.length*100):0);return <section className="project-view"><div className="project-template"><div><span className="kicker">PROJECT TEMPLATE</span><h2>{project?.title||'Project'}</h2><p>{project?.data?.description||'A focused container with its own status, timeline and task list.'}</p></div><span className={'pill status-pill status-'+statusClass(project?.data?.status)}>{statusText(project?.data?.status||'active')}</span></div><div className="project-metrics"><div><span className="kicker">PROGRESS</span><b>{progress}%</b><div className="progress-track"><i style={{width:`${Math.min(100,Math.max(0,progress))}%`}}/></div></div><div><span className="kicker">OPEN TASKS</span><b>{openTasks.length}</b><small>{done} completed</small></div><div><span className="kicker">TARGET</span><b>{project?.data?.target_date||'No date'}</b></div></div><DataView kind="Task" records={{Task:tasks}} onOpen={onOpen} onAdd={(kind,defaults={})=>onAdd(kind,{...defaults,project_id:project.id})} onComplete={onComplete} query={query}/></section>}
function CollectionDetail({collection,rows,onOpen,onAdd}){const fields=collection?.data?.fields||[];return <section className="collection-detail"><div className="view-toolbar"><div><span className="kicker">COLLECTION</span><h2>{collection?.title||'Table'}</h2><p className="view-description">{collection?.data?.description||`${rows.length} rows · ${fields.length} fields`}</p></div><button className="add" onClick={()=>onAdd('CollectionRecord')}><span>+</span> New row</button></div>{rows.length?<div className="records-table"><div className="table-head" style={{gridTemplateColumns:`minmax(180px,1.3fr) repeat(${fields.length},minmax(100px,1fr)) 42px`}}><span>Record</span>{fields.map(field=><span key={field.key}>{field.label||field.key}</span>)}<span/></div>{rows.map(row=><div className="record-row" key={row.id} style={{gridTemplateColumns:`minmax(180px,1.3fr) repeat(${fields.length},minmax(100px,1fr)) 42px`}}><button className="record-title" onClick={()=>onOpen('CollectionRecord',row)}><b>{row.title}</b><small>{row.id}</small></button>{fields.map(field=><span className={field.type==='status'?'subject-state '+(row.data?.[field.key]==='Закрыт'?'closed':row.data?.[field.key]==='В процессе'?'progress':''):'record-detail'} key={field.key}>{display(row.data?.[field.key])}</span>)}<button className="row-arrow" aria-label={`Open ${row.title}`} onClick={()=>onOpen('CollectionRecord',row)}>↗</button></div>)}</div>:<Empty title="This table is empty" detail="Add the first row to start using your collection." onAdd={()=>onAdd('CollectionRecord')}/>}</section>}

const russianWeekdays={понедельник:1,вторник:2,среду:3,среда:3,четверг:4,пятницу:5,пятница:5,субботу:6,суббота:6,воскресенье:0};
function parseTaskIntent(value){
  const result={title:value};
  const take=(pattern,apply)=>{const match=result.title.match(pattern);if(match&&apply(match)!==false){result.title=result.title.replace(match[0],' ').replace(/\s+/g,' ').trim()}};
  const localKey=date=>dateKey(date.toISOString());
  take(/(?<![\p{L}\d])(?:ежедневно|еженедельно|каждый\s+день|каждую\s+неделю|кажд(?:ый|ую)\s+(?:понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье))(?![\p{L}\d])/iu,m=>{result.repeat=m[0].toLowerCase()});
  take(/(?<![\p{L}\d])через\s+(\d+)\s+(?:день|дня|дней)(?![\p{L}\d])/iu,m=>{const d=new Date();d.setDate(d.getDate()+Number(m[1]));result.due_date=localKey(d)});
  if(!result.due_date)take(/(?<![\p{L}\d])(?:сегодня|завтра|послезавтра)(?![\p{L}\d])/iu,m=>{const d=new Date();d.setDate(d.getDate()+({сегодня:0,завтра:1,послезавтра:2}[m[0].toLowerCase()]));result.due_date=localKey(d)});
  if(!result.due_date)take(/(?<![\p{L}\d])(?:в\s+)?(понедельник|вторник|среду|среда|четверг|пятницу|пятница|субботу|суббота|воскресенье)(?![\p{L}\d])/iu,m=>{const d=new Date();d.setDate(d.getDate()+((russianWeekdays[m[1].toLowerCase()]-d.getDay()+7)%7||7));result.due_date=localKey(d)});
  if(!result.due_date)take(/(?<!\d)(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?(?!\d)/u,m=>{const now=new Date(),year=m[3]?Number(m[3].length===2?'20'+m[3]:m[3]):now.getFullYear();const d=new Date(year,Number(m[2])-1,Number(m[1]),12);if(d.getMonth()!==Number(m[2])-1||d.getDate()!==Number(m[1]))return false;result.due_date=localKey(d)});
  const tags=[...result.title.matchAll(/[#@]([\p{L}\d_-]+)/gu)];const statuses=['todo','doing','done','blocked','waiting','cancelled'];const label=[];for(const match of tags){if(match[0][0]==='@'&&statuses.includes(match[1].toLowerCase()))result.status=match[1].toLowerCase();else label.push(match[1])}if(label.length)result.labels=label.join(', ');result.title=result.title.replace(/[#@][\p{L}\d_-]+/gu,'').replace(/\s{2,}/g,' ').trim();return result;
}
function Editor({kind,record,schema,collection,defaults={},taskRecords=[],isStudySubject=false,onClose,onSaved}){const definition=kind==='CollectionRecord'?Object.fromEntries((collection?.data?.fields||[]).filter(field=>!isStudySubject||!(field.type==='text'&&(field.key==='notes'||/^(notes?|заметки?|примечания)$/iu.test(field.label?.trim()||'')))).map(field=>[field.key,field])):(schema?.system?.[kind]||{});const initial=record?.data??defaults.data??{};const [title,setTitle]=useState(record?.title||'');const [data,setData]=useState({...initial});const [fieldsText,setFieldsText]=useState(JSON.stringify(initial.fields||[{key:'name',label:'Name',type:'text'}],null,2));const [saving,setSaving]=useState(false);const [detailsOpen,setDetailsOpen]=useState(Boolean(record));const [error,setError]=useState('');const [intentOpen,setIntentOpen]=useState(false);
const [retry,setRetry]=useState(false);
const pending=useRef(null);
async function submit(op,args){
  if(saving||pending.current&&pending.current.op!==op)return;
  const request=pending.current??{op,args};
  pending.current=request;
  setSaving(true);setError('');
  try{
    const result=await api(request.op,request.args);
    pending.current=null;setRetry(false);onSaved(result.record??record);
  }catch(error){
    const uncertain=['NETWORK_UNKNOWN','OUTCOME_UNKNOWN'].includes(error.code);
    if(!uncertain)pending.current=null;
    setRetry(uncertain);
    setError(uncertain?'Result unknown. Retry sends the same request.':error.code??error.message);
  }finally{setSaving(false)}
}
const updateTitle=value=>{setTitle(value);setIntentOpen(kind==='Task'&&/(?:^|\s)@$/.test(value))};const addIntentToken=(token,isStatus)=>{setTitle(value=>value.replace(/@\s*$/,'')+(isStatus?'':' @'+token));if(isStatus)setData(current=>({...current,status:token}));setIntentOpen(false)};const fields=Object.entries(definition).filter(([key])=>!(['layout','fields'].includes(key)||kind==='Task'&&['routine_id','routine_date'].includes(key)||kind==='Capture'&&key==='status'||kind==='AutomationRun'&&key==='finished_at'));const setField=(key,value)=>setData(current=>({...current,[key]:value}));const save=()=>{
  if(pending.current){void submit(pending.current.op,pending.current.args);return}
  if(!title.trim()&&kind!=='Capture'){setError('A title is required');return}
  const payload={};
  for(const [key] of fields)if(Object.hasOwn(data,key)&&(!record||JSON.stringify(initial[key])!==JSON.stringify(data[key])))payload[key]=data[key];
  const intent=kind==='Task'?parseTaskIntent(title.trim()):{title:title.trim()};
  if(kind==='Task'){if(intent.due_date&&!payload.due_date)payload.due_date=intent.due_date;if(intent.repeat&&!payload.repeat)payload.repeat=intent.repeat;if(intent.labels&&!payload.labels)payload.labels=intent.labels;if(intent.status&&!payload.status)payload.status=intent.status}
  if(typeof payload.amount_minor==='string')try{payload.amount_minor=majorToMinor(payload.amount_minor,String(data.currency??'').trim().toUpperCase())}catch{setError('Enter an amount and a currency code.');return}
  if(kind==='Capture'&&!record)payload.status='new';
  if(kind==='Collection')try{
    const parsed=JSON.parse(fieldsText);
    if(!Array.isArray(parsed)||!parsed.length)throw Error();
    if(!record||JSON.stringify(parsed)!==JSON.stringify(initial.fields))payload.fields=parsed;
  }catch{setError('Fields must be a valid non-empty JSON array');return}
  const name=intent.title||String(data.body||'').trim().slice(0,100);
  if(record&&name===record.title&&!Object.keys(payload).length){onClose();return}
  const args=record?{id:record.id,expected_revision:record.revision,mutation_key:mutationKey(),title:name,data:payload}:
    {kind,title:name,mutation_key:mutationKey(),data:payload,...(defaults.area_id?{area_id:defaults.area_id}:{}),...(defaults.project_id?{project_id:defaults.project_id}:{}),...(kind==='CollectionRecord'?{collection_id:collection.id}:{})};
  void submit(record?'update':'create',args);
};
const transfer=async()=>{
  if(kind!=='Capture'||!record||record.archived_at||record.data.status==='processed'||saving||retry)return;
  setSaving(true);setError('');
  const body=record.data.body;
  try{
    await api('create',{kind:'Task',title:record.title,mutation_key:'capture_task_'+record.id,area_id:record.area_id,project_id:record.project_id,
      data:{status:'todo',description:body.slice(0,8000),...(body.length>8000?{notes:body.slice(8000)}:{})}});
    await api('archive',{id:record.id,expected_revision:record.revision,mutation_key:'capture_archive_'+record.id+'_'+record.revision});
    onSaved(record);
  }catch{setError('Could not confirm transfer. Use Move to tasks again to retry the same operation.')}
  finally{setSaving(false)}
};
const archive=()=>{
  if(!record||saving||retry||!confirm(record.archived_at?'Restore this record?':'Archive this record?'))return;
  void submit(record.archived_at?'restore':'archive',{id:record.id,expected_revision:record.revision,mutation_key:mutationKey()});
};
return <div className="modal-backdrop" onClick={()=>!saving&&!retry&&onClose()}><div className="editor-modal" onClick={event=>event.stopPropagation()}><button className="modal-close" aria-label="Close" onClick={()=>!saving&&!retry&&onClose()}>×</button><span className="kicker">{record?'EDIT RECORD':'NEW RECORD'}</span><h2>{kindLabels[kind]||kind}</h2><label className="field-label">Title{kind==='Task'?<textarea rows="1" value={title} onChange={event=>updateTitle(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();save()}}} placeholder="Give this task a clear name" autoFocus/>:<input value={title} onChange={event=>updateTitle(event.target.value)} placeholder="Give this record a clear name" onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();save()}}} autoFocus/>}</label>{kind==='Task'&&intentOpen&&<div className="intent-suggestions" role="listbox"><span>Statuses</span>{[...new Set(['todo','doing','done','blocked','waiting',...taskRecords.map(item=>item.data?.status).filter(Boolean)])].map(token=><button type="button" key={'status-'+token} onClick={()=>addIntentToken(token,true)}>{token}</button>)}<span>Labels</span>{[...new Set(['work','study','personal',...taskRecords.flatMap(item=>String(item.data?.labels||'').split(',').map(label=>label.trim()).filter(Boolean))])].map(token=><button type="button" key={'label-'+token} onClick={()=>addIntentToken(token,false)}>#{token}</button>)}</div>}{kind==='Collection'&&<label className="field-label">Field definitions<textarea value={fieldsText} onChange={event=>setFieldsText(event.target.value)} spellCheck="false"/></label>}<button type="button" className="editor-details-toggle" aria-expanded={detailsOpen} onClick={()=>setDetailsOpen(!detailsOpen)}>{detailsOpen?'− Hide details':'+ Add details'}</button>{detailsOpen&&<div className="editor-fields">{fields.map(([key,definition])=>key==='amount_minor'&&moneyKinds.has(kind)?<label key={key} className="field-label">Amount<input inputMode="decimal" value={typeof data.amount_minor==='string'?data.amount_minor:minorToMajorInput(data.amount_minor,data.currency)} onChange={event=>setField(key,event.target.value)}/></label>:<Field key={key} name={key} definition={definition} value={data[key]} onChange={value=>setField(key,value)}/>)}</div>}{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-footer"><div>{record&&<button className="danger-button" onClick={archive}>{record.archived_at?'Restore':'Archive'}</button>}</div><div className="modal-actions">{kind==='Capture'&&record&&!record.archived_at&&record.data.status!=='processed'&&<button className="cancel" disabled={saving||retry} onClick={transfer}>Move to tasks</button>}<button className="cancel" disabled={saving||retry} onClick={onClose}>Cancel</button><button className="add" disabled={saving} onClick={save}>{saving?'Saving…':retry?'Retry request':record?'Save changes':'Create'}</button></div></div></div></div>}
function Field({name,definition,value,onChange}){const label=labels[name]||name.replaceAll('_',' ');const type=definition.type;if(type==='select'||type==='status')return <label className="field-label">{label}<select value={value??''} onChange={event=>onChange(event.target.value||null)}><option value="">Select {label.toLowerCase()}</option>{definition.options?.map(option=><option value={option} key={option}>{statusText(option)}</option>)}</select></label>;if(type==='checkbox')return <label className="checkbox-field"><input type="checkbox" checked={Boolean(value)} onChange={event=>onChange(event.target.checked)}/>{label}</label>;if(type==='relations')return <label className="field-label">{label}<textarea value={Array.isArray(value)?value.join('\n'):''} onChange={event=>onChange(event.target.value.split(/\s+/).filter(Boolean))}/></label>;if(type==='rating'||type==='number'||type==='integer')return <label className="field-label">{label}<input type="number" value={value??''} onChange={event=>onChange(event.target.value===''?null:Number(event.target.value))}/></label>;if(type==='date')return <label className="field-label">{label}<input type="date" value={value??''} onChange={event=>onChange(event.target.value||null)}/></label>;if(type==='datetime')return <label className="field-label">{label}<input type="datetime-local" value={value?dateKey(value)+'T'+new Date(value).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):''} onChange={event=>onChange(event.target.value?new Date(event.target.value).toISOString():null)}/></label>;if(type==='text'||!type)return <label className="field-label">{label}{name==='status'?<><input list="task-status-options" value={value??''} onChange={event=>onChange(event.target.value||null)} placeholder="Type or choose a status"/><datalist id="task-status-options"><option value="todo"/><option value="doing"/><option value="done"/><option value="blocked"/><option value="waiting"/><option value="cancelled"/></datalist></>:name==='labels'?<><input list="task-label-options" value={value??''} onChange={event=>onChange(event.target.value||null)} placeholder="Type #label or @status"/><datalist id="task-label-options"><option value="work"/><option value="study"/><option value="personal"/><option value="urgent"/></datalist></>:(definition.max||0)>1000?<textarea value={value??''} onChange={event=>onChange(event.target.value||null)} placeholder={label}/>:<input value={value??''} onChange={event=>onChange(event.target.value||null)} placeholder={name==='repeat'?'Daily, weekly, каждый день, каждую пятницу…':label}/>}</label>;return <label className="field-label">{label}<input value={value??''} onChange={event=>onChange(event.target.value||null)} placeholder={type}/></label>}

function CompletedView({tasks,onOpen,onComplete,partial}){const groups=new Map();for(const task of tasks.filter(isTaskDone)){const date=dateKey(task.data?.completed_at)||'';if(!groups.has(date))groups.set(date,[]);groups.get(date).push(task)}const days=[...groups.keys()].sort((a,b)=>b.localeCompare(a));return <section><div className="view-toolbar"><div><span className="kicker">COMPLETED</span><h2>Completed tasks</h2></div></div>{partial&&<p className="warning">Only the first 250 tasks are shown.</p>}{days.length?days.map(day=><section className="completed-group" key={day||'unknown'}><h3>{day?new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'Date unknown'}</h3>{groups.get(day).map(task=><TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete}/>)}</section>):<Empty title="No completed tasks yet" detail="Finished tasks will appear here."/>}</section>}
function ActivityView({items,cursor,busy,onMore,onOpen}){return <section><div className="view-toolbar"><div><span className="kicker">ACTIVITY</span><h2>Changes across your workspace</h2></div></div>{items.length?items.flatMap(group=>group.changes.map(change=>({...change,request_id:group.request_id,created_at:group.created_at}))).map(item=>{const before=item.before,after=item.after;const action=!before?'Created':!before.archived_at&&after.archived_at?'Archived':before.archived_at&&!after.archived_at?'Restored':!isTaskDone(before)&&isTaskDone(after)?'Completed':isTaskDone(before)&&!isTaskDone(after)?'Reopened':'Updated';return <div className="activity-row" key={item.request_id+':'+item.record_id}><span className="activity-dot"/><button onClick={()=>onOpen(after.kind,after)}><b>{after.title}</b><small>{action} · {kindLabels[after.kind]||after.kind}</small></button><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div>}):<Empty title="No changes yet" detail="Your workspace changes will appear here."/>}{cursor&&<button className="cancel activity-more" onClick={onMore} disabled={busy}>{busy?'Loading…':'Load more'}</button>}</section>}

class EditorBoundary extends React.Component{
  constructor(props){super(props);this.state={failed:false}}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<div className="modal-backdrop"><div className="editor-modal"><h2>Could not open editor</h2><p>Close this window and try again.</p><button className="add" onClick={this.props.onClose}>Close</button></div></div>:this.props.children}
}

function TaskEditorBridge({editor,records,sections,projects,onClose,onSaved}){
  const [saving,setSaving]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false);const pending=useRef(null);
  const send=async request=>{if(saving)return;setSaving(true);setError('');try{const result=await api(request.op,request.args);pending.current=null;setUncertain(false);clearTaskDraft(editor.record,editor.defaults);onSaved(result.record)}catch(caught){const unknown=['NETWORK_UNKNOWN','OUTCOME_UNKNOWN'].includes(caught.code);if(!unknown)pending.current=null;setUncertain(unknown);setError(unknown?'Result unknown. Retry will use the same request.':caught.code||caught.message||'Could not save task')}finally{setSaving(false)}};
  const submit=({title,data,project_id})=>{if(!title.trim()){setError('Enter a task name');return}if(['done','completed'].includes(String(data.status||'').toLowerCase())&&!isTaskDone(editor.record||{})){setError('Complete the task using its circle so subtasks are completed too.');return}const record=editor.record;const defaults=editor.defaults||{};const args=record?{id:record.id,expected_revision:record.revision,mutation_key:mutationKey(),title,data,project_id}:{kind:'Task',title,mutation_key:mutationKey(),data,...(defaults.area_id?{area_id:defaults.area_id}:{}),...(project_id?{project_id}:{})};pending.current={op:record?'update':'create',args};void send(pending.current)};
  return <TaskEditor record={editor.record} defaults={editor.defaults} taskRecords={records.Task||[]} projects={projects} sections={sections} onClose={uncertain?()=>{}:onClose} onSubmit={submit} busy={saving} error={error} onRetry={uncertain?()=>send(pending.current):undefined} retryLabel={uncertain?'Retry request':'Save task'}/>;
}

function App(){
  const [active,setActive]=useState(location.hash.slice(1)||'home');
  const [schema,setSchema]=useState(null);
  const [records,setRecords]=useState({});
  const [partial,setPartial]=useState({});
  const loadId=useRef(0);
  const recordsVersion=useRef(0);
  const finishing=useRef(new Set());
  const completionJournal=useRef(new Map());const moveJournal=useRef(new Map());const subjectRequests=useRef(new Map());const subjectMutationVersion=useRef(0);
  const [retryCompletion,setRetryCompletion]=useState(null);
  const [collections,setCollections]=useState([]);
  const [selectedCollection,setSelectedCollection]=useState(null);
  const [selectedSubject,setSelectedSubject]=useState(null);
  const [selectedProject,setSelectedProject]=useState(null);
  const [areas,setAreas]=useState([]);
  const [selectedArea,setSelectedArea]=useState(null);
  const [loading,setLoading]=useState(true);
  const [loadedView,setLoadedView]=useState(null);const viewCache=useRef(new Map());
  const expandedSubjects=useRef(new Set());const [subjectLoading,setSubjectLoading]=useState(()=>new Set());
  const [pendingTasks,setPendingTasks]=useState(()=>new Set());
  const activeRef=useRef(active);activeRef.current=active;
  const [error,setError]=useState('');
  const [query,setQuery]=useState('');
  const [editor,setEditor]=useState(null);
  const [notice,setNotice]=useState('');
  const [addMenu,setAddMenu]=useState(false);
  const [sections,setSections]=useState([]);const [sectionPartial,setSectionPartial]=useState(false);const [projectsForEditor,setProjectsForEditor]=useState([]);const [activityItems,setActivityItems]=useState([]),[activityCursor,setActivityCursor]=useState(null),[activityBusy,setActivityBusy]=useState(false);
  const sectionScope=active.startsWith('project:')?{scope_type:'project',scope_id:active.slice(8)}:active.startsWith('area:')?{scope_type:'area',scope_id:active.slice(5)}:active.startsWith('subject:')?{scope_type:'subject',scope_id:active.slice(8)}:{scope_type:'global'};

  const restoreView=view=>{setError('');const cached=viewCache.current.get(view);if(!cached){setLoadedView(null);setLoading(true);return false}setRecords(cached.records);setPartial(cached.partial);setSelectedArea(cached.area||null);setSelectedProject(cached.project||null);setSelectedSubject(cached.subject||null);setSelectedCollection(cached.collection||null);if(cached.areas)setAreas(cached.areas);if(cached.collections)setCollections(cached.collections);if(cached.activity){setActivityItems(cached.activity.items);setActivityCursor(cached.activity.cursor)}setLoadedView(view);setLoading(false);return true};
  const select=view=>{
    if(view!==activeRef.current){activeRef.current=view;loadId.current++;expandedSubjects.current.clear();restoreView(view);setActive(view)}
    if(location.hash!=='#'+view)history.pushState(null,'','#'+view);setQuery('');
  };
  const load=async({background=false}={})=>{
    if(activeRef.current!==active)return;const request=++loadId.current,version=recordsVersion.current;
    if(!background){setLoading(true);setError('')}
    const valid=()=>request===loadId.current&&version===recordsVersion.current&&activeRef.current===active;
    const commit=state=>{if(!valid())return;setError('');viewCache.current.set(active,state);setRecords(state.records);setPartial(state.partial);setSelectedArea(state.area||null);setSelectedProject(state.project||null);setSelectedSubject(state.subject||null);setSelectedCollection(state.collection||null);if(state.collections)setCollections(state.collections);if(state.areas)setAreas(state.areas);if(state.activity){setActivityItems(state.activity.items);setActivityCursor(state.activity.cursor)}setLoadedView(active)};
    try{
      const preparation=Promise.all([schema?Promise.resolve(schema):api('schema'),readAll({kind:'Section'})]).then(value=>({value}),error=>({error}));
      const areaId=active.startsWith('area:')?active.slice(5):null,subjectId=active.startsWith('subject:')?active.slice(8):null,collectionId=active.startsWith('collection:')?active.slice(11):null,projectId=active.startsWith('project:')?active.slice(8):null;
      let state;
      if(active==='activity'){const result=await api('activity',{limit:30});state={records:{},partial:{},activity:{items:result.items,cursor:result.next_cursor}}}
      else if(subjectId){const [subjectResult,tasks,notes]=await Promise.all([api('get',{id:subjectId}),readAll({kind:'Task',subject_id:subjectId}),readAll({kind:'JournalEntry',subject_id:subjectId})]);const subject=subjectResult.record,collection=subject?.collection_id?(await api('get',{id:subject.collection_id})).record:null;state={subject,collection,records:{Task:tasks.items,JournalEntry:notes.items},partial:{Task:tasks.partial,JournalEntry:notes.partial}}}
      else if(projectId){const [project,tasks]=await Promise.all([api('get',{id:projectId}),readAll({kind:'Task',project_id:projectId})]);state={project:project.record,records:{Task:tasks.items},partial:{Task:tasks.partial}}}
      else if(areaId){
        const area=(await api('get',{id:areaId})).record;const study=/^(уч[её]ба|study)$/iu.test(area?.title?.trim()||'');
        if(study){const tableResult=await readAll({kind:'Collection',area_id:areaId});const matches=tableResult.items.filter(item=>item.title==='Предметы');if(matches.length>1)throw Object.assign(Error('Several collections are named Предметы. Rename the intended collection.'),{code:'AMBIGUOUS_SUBJECT_COLLECTION'});const collection=matches[0]||null;const rows=collection?await readAll({kind:'CollectionRecord',collection_id:collection.id}):{items:[],partial:false};const ids=[...expandedSubjects.current].filter(id=>rows.items.some(row=>row.id===id));const details=await Promise.all(ids.map(async id=>{const [tasks,notes]=await Promise.all([readAll({kind:'Task',subject_id:id}),readAll({kind:'JournalEntry',subject_id:id})]);return {tasks,notes}}));state={area,collection,records:{Task:details.flatMap(x=>x.tasks.items),JournalEntry:details.flatMap(x=>x.notes.items),CollectionRecord:rows.items,Collection:tableResult.items},partial:{Task:details.some(x=>x.tasks.partial),JournalEntry:details.some(x=>x.notes.partial),CollectionRecord:rows.partial,Collection:tableResult.partial}}}
        else {const kinds=/^(финансы|finance)$/iu.test(area?.title?.trim()||'')?['Task','Expense','Income']:['Task'];const results=await Promise.all(kinds.map(kind=>readAll({kind,area_id:areaId})));state={area,records:Object.fromEntries(kinds.map((kind,i)=>[kind,results[i].items])),partial:Object.fromEntries(kinds.map((kind,i)=>[kind,results[i].partial]))}}
      }else if(collectionId){const [collection,rows]=await Promise.all([api('get',{id:collectionId}),readAll({kind:'CollectionRecord',collection_id:collectionId})]);state={collection:collection.record,records:{CollectionRecord:rows.items},partial:{CollectionRecord:rows.partial}}}
      else {const kinds=active==='home'?['Task']:active==='calendar'?['Task','Event']:active==='collections'?['Collection']:active==='areas'?['Area']:active==='finance'?['Expense','Income']:active==='integrations'?['ContextDocument','ExternalReference','IntegrationState','IntegrationOperation']:active==='automations'?['AutomationRun']:[kindForView[active]||'Task'];const responses=await Promise.all(kinds.map(kind=>readAll({kind})));const records=Object.fromEntries(kinds.map((kind,i)=>[kind,responses[i].items]));state={records,partial:Object.fromEntries(kinds.map((kind,i)=>[kind,responses[i].partial])),...(records.Collection&&{collections:records.Collection}),...(records.Area&&{areas:records.Area})}}
      const prepared=await preparation;if(prepared.error)throw prepared.error;const [currentSchema,sectionsResult]=prepared.value;if(!valid())return;setSchema(currentSchema);setSections(sectionsResult.items);setSectionPartial(sectionsResult.partial);commit(state);
    }catch(caught){if(valid()){if(background)setNotice('Could not refresh. Your last confirmed changes are shown.');else {setLoadedView(active);setError(caught.code||caught.message||'Could not load workspace')}}}finally{if(valid())setLoading(false)}
  };
  useEffect(()=>{const onHash=()=>{const view=location.hash.slice(1)||'home';activeRef.current=view;loadId.current++;expandedSubjects.current.clear();restoreView(view);setActive(view)};addEventListener('hashchange',onHash);return()=>removeEventListener('hashchange',onHash)},[]);
  useEffect(()=>{void load({background:viewCache.current.has(active)})},[active]);
  const toggleSubject=async(subject,open)=>{if(!open){expandedSubjects.current.delete(subject.id);subjectRequests.current.set(subject.id,(subjectRequests.current.get(subject.id)||0)+1);return}const token=(subjectRequests.current.get(subject.id)||0)+1;subjectRequests.current.set(subject.id,token);expandedSubjects.current.add(subject.id);recordsVersion.current++;setSubjectLoading(old=>new Set(old).add(subject.id));const view=activeRef.current,version=subjectMutationVersion.current;try{const [tasks,notes]=await Promise.all([readAll({kind:'Task',subject_id:subject.id}),readAll({kind:'JournalEntry',subject_id:subject.id})]);if(activeRef.current!==view||subjectRequests.current.get(subject.id)!==token||version!==subjectMutationVersion.current||!expandedSubjects.current.has(subject.id))return;setRecords(old=>({...old,Task:[...(old.Task||[]).filter(item=>item.data?.subject_id!==subject.id),...tasks.items],JournalEntry:[...(old.JournalEntry||[]).filter(item=>item.data?.subject_id!==subject.id),...notes.items]}));setPartial(old=>({...old,Task:old.Task||tasks.partial,JournalEntry:old.JournalEntry||notes.partial}))}catch(error){setNotice(error.code||'Could not load subject')}finally{if(subjectRequests.current.get(subject.id)===token)setSubjectLoading(old=>{const next=new Set(old);next.delete(subject.id);return next})}};

  const open=(kind,record=null)=>{
    if(kind==='calendar')return select('calendar');
    if(kind==='tasks')return select('tasks');
    if(kind==='Collection')return select('collection:'+record.id);
    if(kind==='Area')return select('area:'+record.id);
    if(kind==='Project')return select('project:'+record.id);
    if(kind==='CollectionRecord'&&(active.startsWith('area:')||selectedCollection?.title==='Предметы'))return select('subject:'+record.id);
    setEditor({kind,record,collection:selectedCollection});
  };

  const add=async(kind,defaults={})=>{
    const inferred=kind||(
      active==='home'?'Capture':
      active.startsWith('collection:')?'CollectionRecord':
      active.startsWith('subject:')?'Task':
      active.startsWith('project:')?'Task':
      active.startsWith('area:')?'Task':
      kindForView[active]||'Capture'
    );
    const context={...defaults};if((inferred==='Task'||inferred==='JournalEntry')&&active.startsWith('subject:')&&selectedCollection?.area_id)context.area_id=selectedCollection.area_id;
    if((inferred==='Task'||inferred==='JournalEntry')&&active.startsWith('area:')&&selectedArea)context.area_id=selectedArea.id;
    if(inferred==='Task'&&active.startsWith('project:')&&selectedProject)context.project_id=selectedProject.id;
    if(inferred==='JournalEntry'&&!defaults.data?.date)context.data={...(context.data||{}),date:localDate()};
    if((inferred==='Task'||inferred==='JournalEntry')&&active.startsWith('subject:')&&selectedSubject){
      context.data={...(context.data||{}),subject_id:selectedSubject.id};
    }
    if(active==='today'&&inferred==='Task')context.data={scheduled_at:new Date().toISOString(),...(context.data||{})};
    let collection=selectedCollection;
    if(inferred==='CollectionRecord'&&!collection&&selectedArea){
      try{const result=await api('create',{kind:'Collection',title:'Предметы',area_id:selectedArea.id,mutation_key:'subjects_'+selectedArea.id,data:{fields:SUBJECT_FIELDS}});collection=result.record;setSelectedCollection(collection)}
      catch(caught){setNotice(caught.code||'Could not create subjects list');return}
    }
    if(inferred==='CollectionRecord'&&!collection){setNotice('Open a collection before adding a row');return}
    setEditor({kind:inferred,record:null,collection,defaults:context});
  };

  useEffect(()=>{if(editor?.kind==='Task')readAll({kind:'Project'}).then(result=>setProjectsForEditor(result.items)).catch(()=>setProjectsForEditor([]))},[editor]);
  const changeSection=async(action,options)=>{try{if(action==='create')await api('create',{kind:'Section',title:options.title,mutation_key:mutationKey(),data:{...options.scope,position:options.position}});else if(action==='rename')await api('update',{id:options.record.id,expected_revision:options.record.revision,mutation_key:mutationKey(),title:options.title});else if(action==='convert'){if(sectionPartial||partial.Task)throw Error('Load all tasks and sections before converting');const matches=options.sections.filter(s=>s.title===options.title);if(matches.length>1)throw Error('Multiple sections share this name');let section=matches[0];if(!section){const result=await api('create',{kind:'Section',title:options.title,mutation_key:'legacy_section_'+options.tasks[0].id,data:{...options.scope,position:options.sections.length?Math.max(...options.sections.map(s=>s.data.position||0))+1:0}});section=result.record}for(const task of options.tasks)if(task.data.section===options.title&&!task.data.section_id)await api('update',{id:task.id,expected_revision:task.revision,mutation_key:'legacy_task_'+task.id+'_'+task.revision,data:{section_id:section.id,section:null}})}else if(action==='move'){const index=options.sections.findIndex(s=>s.id===options.record.id),other=options.sections[index+options.direction];if(!other)return;const position=options.record.data.position||0,otherPosition=other.data.position||0;await api('update',{id:options.record.id,expected_revision:options.record.revision,mutation_key:mutationKey(),data:{position:otherPosition===position?Math.max(0,position+options.direction):otherPosition}});if(otherPosition!==position)await api('update',{id:other.id,expected_revision:other.revision,mutation_key:mutationKey(),data:{position}})}viewCache.current.clear();await load({background:true})}catch(error){setNotice(error.code||error.message||'Could not update section');void load({background:true});throw error}};
  const moreActivity=async()=>{if(!activityCursor||activityBusy)return;setActivityBusy(true);try{const result=await api('activity',{limit:30,cursor:activityCursor});setActivityItems(items=>[...items,...result.items]);setActivityCursor(result.next_cursor)}catch(error){setNotice(error.code||'Could not load activity')}finally{setActivityBusy(false)}};

  const complete=async record=>{
    if(finishing.current.has(record.id))return;
    let operation=completionJournal.current.get(record.id);
    if(operation?.blocked){setNotice('The recurring task changed after its next occurrence was created. Review both tasks before continuing.');return}
    if(!operation){
      if(isTaskDone(record))operation={phase:'complete',operation:'update',args:{id:record.id,expected_revision:record.revision,mutation_key:mutationKey(),data:{status:'todo',completed_at:null}},record};
      else {const next=nextRepeatDate(record);if(record.data?.repeat&&!next){setNotice('Repeat not recognized. Use daily, weekly, or a weekday.');return}const {completed_at,routine_id,routine_date,scheduled_at,...data}=record.data;const repeatArgs=next?{kind:'Task',title:record.title,mutation_key:'repeat_'+record.id+'_'+record.revision,data:{...data,status:'todo',due_date:next,...(scheduled_at?{scheduled_at:new Date(next+'T'+new Date(scheduled_at).toTimeString().slice(0,8)).toISOString()}:{})},...(record.area_id?{area_id:record.area_id}:{}),...(record.project_id?{project_id:record.project_id}:{})}:null;operation={phase:repeatArgs?'repeat':'complete',repeatArgs,operation:'complete_tree',args:{id:record.id,expected_revision:record.revision,mutation_key:'complete_'+record.id+'_'+record.revision},record}}
      completionJournal.current.set(record.id,operation);
    }
    finishing.current.add(record.id);setPendingTasks(previous=>new Set(previous).add(record.id));setRetryCompletion(null);
    try{
      if(operation.phase==='repeat'){const created=await api('create',operation.repeatArgs);applyRecords([created.record]);operation.phase='complete'}
      const result=await api(operation.operation,operation.args);applyRecords(result.records||[result.record]);completionJournal.current.delete(record.id);setNotice(operation.operation==='update'?'Task reopened':'Task completed');setTimeout(()=>setNotice(''),2200);void load({background:true});
    }catch(caught){const uncertain=['OUTCOME_UNKNOWN','NETWORK_UNKNOWN'].includes(caught.code);if(uncertain){setNotice('The result is unknown. Retry the same request to check it.');setRetryCompletion(()=>()=>complete(operation.record))}else if(operation.repeatArgs&&operation.phase==='complete'){operation.blocked=true;setNotice('The next occurrence was created, but completion failed. Review both tasks before continuing.')}else{completionJournal.current.delete(record.id);setNotice(caught.code||'Could not update task')}void load({background:true})}
    finally{finishing.current.delete(record.id);setPendingTasks(previous=>{const next=new Set(previous);next.delete(record.id);return next})}
  };

  const moveTaskDate=async(record,day)=>{
    if(finishing.current.has(record.id))return;
    let operation=moveJournal.current.get(record.id);
    if(operation&&operation.day!==day){setNotice('Finish checking the previous move before scheduling another day.');return}
    if(!operation){operation={record,day,args:{id:record.id,expected_revision:record.revision,mutation_key:mutationKey(),data:{scheduled_at:day?new Date(day+'T'+(record.data.scheduled_at?new Date(record.data.scheduled_at).toTimeString().slice(0,8):'12:00:00')).toISOString():null}}};moveJournal.current.set(record.id,operation)}
    finishing.current.add(record.id);setPendingTasks(previous=>new Set(previous).add(record.id));setRetryCompletion(null);
    try{const result=await api('update',operation.args);moveJournal.current.delete(record.id);applyRecords([result.record]);setNotice(day?`Scheduled for ${day}`:'Removed from the week');setTimeout(()=>setNotice(''),1800);void load({background:true})}
    catch(caught){if(['NETWORK_UNKNOWN','OUTCOME_UNKNOWN'].includes(caught.code)){setNotice('The result is unknown. Retry the same request to check it.');setRetryCompletion(()=>()=>moveTaskDate(operation.record,operation.day))}else{moveJournal.current.delete(record.id);setNotice(caught.code||'Could not reschedule task')}void load({background:true})}
    finally{finishing.current.delete(record.id);setPendingTasks(previous=>{const next=new Set(previous);next.delete(record.id);return next})}
  };

  const applyRecords=items=>{viewCache.current.clear();if(activeRef.current!==active)return;recordsVersion.current++;subjectMutationVersion.current++;setRecords(current=>{const next={...current};for(const item of items||[]){if(!item||!next[item.kind])continue;const list=next[item.kind],existing=list.some(row=>row.id===item.id);const relevant=(!active.startsWith('area:')||item.area_id===active.slice(5))&&(!active.startsWith('project:')||item.project_id===active.slice(8))&&(!active.startsWith('subject:')||item.data?.subject_id===active.slice(8));if(existing)next[item.kind]=item.archived_at?list.filter(row=>row.id!==item.id):list.map(row=>row.id===item.id?item:row);else if(relevant&&!item.archived_at)next[item.kind]=[item,...list]}return next})};
  const saved=(record)=>{
    applyRecords([record]);setEditor(null);
    setNotice('Changes saved');
    setTimeout(()=>setNotice(''),2200);
    void load({background:true});
  };

  const view=active==='completed'?<CompletedView tasks={records.Task||[]} partial={partial.Task} onOpen={open} onComplete={complete}/>:active==='activity'?<ActivityView items={activityItems} cursor={activityCursor} busy={activityBusy} onMore={moreActivity} onOpen={async(kind,record)=>{try{const result=await api('get',{id:record.id});open(kind,result.record)}catch(error){setNotice(error.code||'Could not load record')}}}/>:active==='home'?
    <Dashboard records={records} partial={partial} onAdd={add} onOpen={open} onComplete={complete}/>:
    active==='areas'?
    <AreasView areas={areas} onOpen={open} onAdd={add}/>:
    active.startsWith('area:')?
    <AreaDetail area={selectedArea} subjects={records.CollectionRecord||[]} records={records} onOpen={open} onEditSubject={record=>setEditor({kind:'CollectionRecord',record,collection:selectedCollection})} onAdd={add} onComplete={complete} partial={partial} pending={pendingTasks} onSubjectToggle={toggleSubject} subjectLoading={subjectLoading}/>:
    active.startsWith('subject:')?
    <SubjectView subject={selectedSubject} records={records} onOpen={open} onAdd={add} onComplete={complete} query={query}/>:
    active.startsWith('project:')?
    <ProjectView project={selectedProject} records={records} onOpen={open} onAdd={add} onComplete={complete} query={query}/>:
    active==='week'?
    <WeekView tasks={(records.Task??[]).filter(task=>!isTaskDone(task)&&task.data?.status!=='cancelled')} onAdd={add} onOpen={open} onComplete={complete} onMoveDate={moveTaskDate} pending={pendingTasks}/>:
    active==='calendar'?
    <CalendarView records={records} onOpen={open} onAdd={add}/>:
    active==='inbox'?
    <InboxView records={records} onOpen={open} onAdd={add} query={query}/>:active==='collections'?
    <CollectionView collections={collections} onOpen={open} onAdd={add}/>:
    active.startsWith('collection:')?
    <CollectionDetail collection={selectedCollection} rows={records.CollectionRecord||[]} onOpen={open} onAdd={add}/>:
    active==='finance'?
    <MultiKindView title="Finance" kinds={['Expense','Income']} records={records} onOpen={open} onAdd={add} query={query}/>:
    active==='integrations'?
    <MultiKindView title="Integrations" kinds={['ContextDocument','ExternalReference','IntegrationState','IntegrationOperation']} records={records} onOpen={open} onAdd={add} query={query}/>:
    <DataView key={active} kind={kindForView[active]||'Task'} records={active==='today'?{Task:(records.Task??[]).filter(task=>taskDay(task,[localDate()])&&!['done','cancelled'].includes(task.data.status))}:records} onOpen={open} onAdd={add} onComplete={complete} query={query}/>;

  return <PendingContext.Provider value={pendingTasks}><SectionsContext.Provider value={{sections,scope:sectionScope,change:changeSection}}><div className="app-shell">
    <Sidebar active={active} setActive={select}/>
    <main>
      <Header active={active} onAdd={()=>setAddMenu(true)} query={query} setQuery={setQuery}/>
      {notice&&<div className="notice" role="status">{notice}{retryCompletion&&<button onClick={retryCompletion}>Retry</button>}</div>}
      <div className={'main-scroll'+(active==='week'?' main-scroll-week':'')}>
        {sectionPartial&&<p className="warning">Only the first 250 sections are shown.</p>}
        {(loading||loadedView!==active)?(active==='calendar'?<CalendarView records={{Task:[],Event:[]}} onOpen={open} onAdd={add} loading/>:<div className="loading-state"><span className="loading-ring"/>Loading your workspace</div>):
          error?<div className="error-state"><h2>Workspace unavailable</h2><p>{error}</p><button className="add" onClick={()=>void load()}>Try again</button></div>:view}
      </div>
    </main>
    <MobileNav active={active} setActive={select} onAdd={()=>setAddMenu(true)}/>
    {editor&&<EditorBoundary key={(editor.record?.id||'new')+editor.kind} onClose={()=>setEditor(null)}>{editor.kind==='Task'?<TaskEditorBridge editor={editor} records={records} sections={sections.filter(s=>s.data.scope_type==='global'||s.data.scope_type==='project'||s.data.scope_type===sectionScope.scope_type&&(s.data.scope_id||null)===(sectionScope.scope_id||null))} projects={projectsForEditor} onClose={()=>setEditor(null)} onSaved={saved}/>:editor&&<Editor kind={editor.kind} record={editor.record} schema={schema} collection={editor.collection} defaults={editor.defaults} taskRecords={records.Task||[]} isStudySubject={Boolean(editor.kind==='CollectionRecord'&&editor.collection?.title==='Предметы'&&/^(уч[её]ба|study)$/iu.test(selectedArea?.title?.trim()||''))} onClose={()=>setEditor(null)} onSaved={saved}/>}</EditorBoundary>}
    {addMenu&&<AddMenu onClose={()=>setAddMenu(false)} onSelect={kind=>{setAddMenu(false);add(kind)}}/>}
  </div></SectionsContext.Provider></PendingContext.Provider>
}

const route=location.hash.slice(1)||'home';
if(!nav.some(([key])=>key===route)&&!['completed','activity','collections','integrations','automations'].includes(route)&&!/^(collection|area|subject|project):los_[a-f0-9]{32}$/.test(route)&&route!=='page')location.replace('/lifeos/workspace'+location.hash);
else createRoot(document.getElementById('page')).render(<App/>);

