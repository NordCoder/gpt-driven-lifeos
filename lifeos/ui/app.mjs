import {showOverview,disposeOverview} from './workspace.mjs';
import {COMPONENTS,FORMULAS,getValue,selectRows,aggregate,groupRows,localDate,validateLayout,calendarBounds,moneyFormat,minorToMajorInput,majorToMinor} from './config.mjs';
import {PRESETS,presetLayout,SUBJECT_FIELDS,openTasks} from './presets.mjs';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n};
const add=(p,...children)=>{for(const c of children)if(c!=null)p.append(c);return p};
const button=(text,action,cls='')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',action);return b};
const statusNames={active:'Активен',paused:'Пауза',completed:'Завершён',cancelled:'Отменён',inbox:'Входящие',todo:'К выполнению',doing:'В работе',done:'Готово',draft:'Черновик',approved:'Утверждён',closed:'Закрыт',new:'Новый',processed:'Обработан',needs_clarification:'Уточнить',proposed:'Предложено',accepted:'Принято',superseded:'Заменено',rejected:'Отклонено',low:'Низкий',normal:'Обычный',high:'Высокий',urgent:'Срочный',unknown:'Неизвестно',healthy:'Проверено',partial:'Частично',blocked:'Заблокировано',unverified:'Не проверено',missing:'Не найдено',confirmed:'Подтверждено',failed:'Ошибка',planned:'Запланировано',retired:'Устарел',running:'Выполняется / не закрыт',succeeded:'Успешно'};
const kindNames={Area:'Зоны',Goal:'Цели',Project:'Проекты',Task:'Задачи',Routine:'Рутины',DailyPlan:'Планы дня',WeeklyPlan:'Планы недели',JournalEntry:'Дневник',Expense:'Расходы',Income:'Доходы',Metric:'Показатели',Review:'Обзоры',Decision:'Решения',Capture:'Входящие',Event:'События',Collection:'Коллекции',CollectionRecord:'Строки',WorkspacePage:'Страницы',ContextDocument:'Документы контекста',ExternalReference:'Внешние ссылки',IntegrationState:'Состояния интеграций',IntegrationOperation:'Внешние операции',AutomationRun:'Запуски автоматизаций'};
const labels={description:'Описание',notes:'Заметки',status:'Статус',priority:'Приоритет',due_date:'Дедлайн',scheduled_at:'Запланировано',completed_at:'Выполнено',estimate_minutes:'Минуты',target_date:'Целевая дата',progress:'Прогресс',date:'Дата',body:'Текст',amount_minor:'Сумма (минимальные единицы)',currency:'Валюта',category:'Категория',value:'Значение',unit:'Единица',start:'Начало',end:'Конец',fields:'Колонки',layout:'Блоки страницы',week_start:'Начало недели',task_ids:'ID задач',goal_ids:'ID целей',goal_id:'Цель',routine_id:'Рутина',source:'Источник',source_ref:'Ссылка на источник',period:'Период',period_start:'Начало периода',period_end:'Конец периода',cadence:'Периодичность',next_date:'Следующая дата',drive_file_id:'Drive ID',role:'Роль',provider:'Источник',external_key:'Внешний ключ',target_id:'Запись LifeOS (ID)',stream:'Поток',checkpoint:'Позиция обработки',checked_at:'Последняя проверка',last_success_at:'Последний полный успех',intent_key:'Ключ намерения',action:'Действие',plan_id:'План дня (ID)',observed_at:'Наблюдалось',revision_ref:'Ревизия источника',verified_at:'Проверено',url:'Ссылка',workflow:'Сценарий',slot:'Период',scope:'Область',summary:'Результат',finished_at:'Завершён (сервер)',result_ids:'ID результатов',routine_date:'Дата экземпляра рутины'};
const statusLabel=v=>Object.hasOwn(statusNames,v)?statusNames[v]:v;
const fmt=n=>typeof n==='number'?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n):String(n??'—');
const display=v=>v==null?'—':Array.isArray(v)?v.join(', '):typeof v==='boolean'?(v?'Да':'Нет'):typeof v==='number'?fmt(v):String(v);
const today=()=>localDate(new Date().toISOString());
const key=()=> 'ui_'+crypto.randomUUID().replaceAll('-','');
let schema=null, pages=[], collections=[], areas=[], projects=[], active='home', generation=0, saving=false, pending=null, editorSubmit=null, listCache=new Map(), navPartial=false,studyCollectionId='',financeCurrency='RUB';
const notify=text=>{$('notice').textContent=text};
function showError(e){notify(errorText(e))}
const errorText=e=>`${e.code??'Ошибка'}${e.field?' · '+e.field:''}${e.request_id?' · '+e.request_id:''}${e.code==='OUTCOME_UNKNOWN'||e.code==='NETWORK_UNKNOWN'?' — результат неизвестен. Проверь историю; не создавай новую запись повторно.':e.code==='REVISION_CONFLICT'?' — запись изменена. Закрой форму и обнови данные.':''}`;
async function api(op,args={}){let r,j;try{r=await fetch('/api/lifeos/v1/'+op,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},body:JSON.stringify(args)});j=await r.json()}catch{throw Object.assign(Error('NETWORK_UNKNOWN'),{code:'NETWORK_UNKNOWN'})}if(j.status!=='ok')throw Object.assign(Error(j.error?.code??'HTTP_'+r.status),{...j.error,request_id:j.request_id});return j}
async function readAll(source){const cacheKey=JSON.stringify(source);if(listCache.has(cacheKey))return listCache.get(cacheKey);const p=(async()=>{if(source.plan_scope){const daily=source.plan_scope==='daily',bounds=calendarBounds();const kind=daily?'DailyPlan':'WeeklyPlan',date=daily?bounds.today:bounds.weekStart;const plans=await readAll({kind,plan_date:date});if(plans.partial||plans.items.length>1)throw Object.assign(Error(),{code:'PLAN_CONFLICT'});const plan=plans.items[0];if(!plan)return {items:[],partial:false,note:'План на этот период ещё не создан.'};const result=await readAll({kind:'Task',plan_id:plan.id});const ids=plan.data.task_ids??[],byId=new Map(result.items.map(x=>[x.id,x]));const items=ids.map(id=>byId.get(id)).filter(Boolean);const missing=ids.length-items.length;return {...result,items,note:`План: ${statusLabel(plan.data.status)} · ${items.length} из ${ids.length} выбранных задач.${missing?' Часть задач архивирована или недоступна.':''}`}}let cursor=null,items=[],pages=0;do{const r=await api('list',{...source,full:true,limit:Math.min(50,250-items.length),cursor});items.push(...r.items);cursor=r.next_cursor;pages++}while(cursor&&items.length<250&&pages<20);return {items,partial:!!cursor}})();listCache.set(cacheKey,p);try{return await p}catch(e){listCache.delete(cacheKey);throw e}}
async function loadNav(){const results=await Promise.all(['WorkspacePage','Collection','Area','Project'].map(kind=>readAll({kind})));[pages,collections,areas,projects]=results.map(r=>r.items);navPartial=results.some(r=>r.partial);}
const block=(type,title,source,extra={})=>({key:'b_'+type,type,title,source,span:2,...extra});
const builtins={
  home:{title:'Обзор',icon:'⌂',layout:()=>[
    block('list','Открытые задачи',{kind:'Task'},{key:'home_tasks',span:1,filters:openTasks,sort:{field:'data.due_date',direction:'asc'}}),
    block('list','Входящие',{kind:'Capture'},{key:'inbox',span:1,filters:[{field:'data.status',op:'neq',value:'processed'}],sort:{field:'created_at',direction:'desc'}}),
    block('list','Активные проекты',{kind:'Project'},{key:'projects',span:1,filters:[{field:'data.status',op:'eq',value:'active'}]})
  ]},
  tasks:{title:'Задачи',icon:'☷',layout:()=>[
    block('list','Список задач',{kind:'Task'},{sort:{field:'data.due_date',direction:'asc'}}),
    block('board','По статусу',{kind:'Task'},{group_by:'data.status'})
  ]},
  calendar:{title:'Календарь',icon:'▦',layout:()=>[
    block('calendar','События',{kind:'Event'},{date_field:'data.start'}),
    block('calendar','Дедлайны',{kind:'Task'},{key:'deadlines',date_field:'data.due_date'})
  ]},
  collections:{title:'Коллекции',icon:'▤',description:'Пользовательские таблицы с собственными полями.'},
  records:{title:'Все данные',icon:'◇',description:'Просмотр и редактирование системных записей.'}
};

const iconPaths={
  home:'M3 10 12 3l9 7v10H3z M9 20v-6h6v6',
  inbox:'M3 12l3-7h12l3 7v7H3z M3 12h5l2 3h4l2-3h5',
  today:'M4 5h16v15H4z M8 3v4m8-4v4M4 9h16 M12 13v4',
  calendar:'M4 5h16v15H4z M8 3v4m8-4v4M4 9h16 M8 13h2m4 0h2m-8 3h2m4 0h2',
  tasks:'M5 5h14v14H5z M8 12l3 3 5-6',
  projects:'M3 7h7l2 2h9v10H3z',
  routines:'M20 11a8 8 0 1 0-2 6m2-11v5h-5',
  study:'M2 9l10-5 10 5-10 5z M6 11v5c3 3 9 3 12 0v-5',
  finance:'M3 6h18v13H3z M15 10h6v5h-6z',
  journal:'M5 4h14v16H5z M9 4v16m3-11h4m-4 4h4',
  reviews:'M4 20h16 M6 16l5-6 4 3 5-8',
  collections:'M4 4h16v16H4z M4 10h16 M10 10v10',
  integrations:'M9 15l6-6 M8 16l-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 6a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-1 1',
  automations:'M13 2 5 13h6l-1 9 9-12h-6z',
  records:'M5 6c0-4 14-4 14 0v12c0 4-14 4-14 0z M5 6c0 4 14 4 14 0m-14 6c0 4 14 4 14 0',
  audit:'M12 7v5l3 2 M4 12a8 8 0 1 0 8-8 M4 4v8h7'
};
function navIcon(view,fallback){
  const icon=el('span','nav-icon');
  icon.setAttribute('aria-hidden','true');
  const path=iconPaths[view==='week'?'calendar':view];
  if(path)icon.append(add(svg('svg',{viewBox:'0 0 24 24'}),svg('path',{d:path})));
  else icon.textContent=fallback;
  return icon;
}
function route(){const h=location.hash.slice(1);return Object.hasOwn(PRESETS,h)||/^(home|tasks|calendar|collections|records|audit|page:los_[0-9a-f]{32}|collection:los_[0-9a-f]{32}|area:los_[0-9a-f]{32})$/.test(h)?h:'home'}
function go(v){if(location.hash==='#'+v){void refresh();return}location.hash=v}
const primaryViews=['home','today','inbox','tasks','calendar'];
const otherViews=['week','projects','journal','reviews','collections','integrations','automations','records','audit'];

function viewItem(id){
  const view=PRESETS[id]??builtins[id]??{title:'Журнал действий',icon:'◷'};
  return {id,title:view.title,icon:view.icon};
}
function customItems(records,prefix,icon){
  return records.map(record=>({id:prefix+':'+record.id,title:record.title,icon}));
}
function navigationEntry(item,onSelect=go){
  const entry=button('',()=>onSelect(item.id),active===item.id?'active':'');
  add(entry,navIcon(item.id,item.icon),el('span','nav-title',item.title));
  if(active===item.id)entry.setAttribute('aria-current','page');
  return entry;
}
const isStudyArea=area=>/^уч[её]ба$/iu.test(area.title.trim());
function nav(){
  const n=$('navigation');
  n.replaceChildren();
  for(const [label,views] of [
    ['План',primaryViews.concat('week')],
    ['Личное',otherViews.slice(1,7).filter(id=>id!=='study')],
    ['Система',otherViews.slice(7)]
  ]){
    const row=el('div','nav-group');
    row.setAttribute('role','group');row.setAttribute('aria-label',label);
    row.append(el('div','section-label',label));
    row.append(...views.map(id=>navigationEntry(viewItem(id))));
    n.append(row);
  }
  const studyArea=areas.find(isStudyArea);
  const areaLinks=customItems(areas,'area','○');
  const studyLink=studyArea?{id:'area:'+studyArea.id,title:studyArea.title,icon:'▤'}:viewItem('study');
  const groups=[
    ['Зоны',[studyLink,...areaLinks.filter(item=>item.id!==studyLink.id)],'+ Зона','Area'],
    ['Сохранённые виды',customItems(pages,'page','▧'),null,null]
  ];
  for(const [title,items,label,kind] of groups){
    const row=add(el('div','nav-personal'),el('span','section-label',title),...items.map(item=>navigationEntry(item)));
    if(!kind)row.firstElementChild.title='Пользовательские виды: сохранённые наборы списков, таблиц и календарей';
    if(kind)row.append(button(label,()=>edit(kind),'nav-add'));
    if(kind||items.length)n.append(row);
  }
  if(navPartial)n.append(el('small','muted','Навигация загружена частично'));
}
function openDirectory(){
  if($('modal').open||$('directory').open)return;
  $('directory-input').value='';
  renderDirectory();
  $('directory').showModal();
  $('directory-input').focus();
}
function renderDirectory(){
  const query=$('directory-input').value.trim().toLocaleLowerCase('ru-RU');
  const rows=[
    ...primaryViews.map(viewItem),...otherViews.map(viewItem),
    ...customItems(areas,'area','○'),...customItems(collections,'collection','▤'),...customItems(pages,'page','▧')
  ].filter(item=>item.title.toLocaleLowerCase('ru-RU').includes(query));
  const results=$('directory-results');
  results.replaceChildren(...rows.map(item=>navigationEntry(item,id=>{$('directory').close();go(id)})));
  if(!rows.length)results.append(el('p','empty','Ничего не найдено.'));
}
function directoryKeys(event){
  const input=$('directory-input'),entries=Array.from($('directory-results').querySelectorAll('button'));
  const current=entries.indexOf(document.activeElement);
  if(event.key==='Enter'&&document.activeElement===input&&entries.length){
    event.preventDefault();entries[0].click();return;
  }
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  const next=event.key==='ArrowDown'?Math.min(current+1,entries.length-1):current-1;
  (entries[next]??input).focus();
}
const fullDate=new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long'});
const monthDay=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'});
const dateFromKey=value=>new Date(value+'T12:00:00');
function pageDate(){
  if(active==='home'||active==='today')return fullDate.format(new Date());
  if(active!=='week')return '';
  const start=dateFromKey(calendarBounds().weekStart),end=new Date(start);
  end.setDate(start.getDate()+6);
  return monthDay.format(start)+' — '+monthDay.format(end);
}
function header(title,desc,actions=[]){
  $('crumb').textContent=title;
  document.title=title+' — LifeOS';
  const date=pageDate();
  const heading=add(el('div','page-title'),date?el('p','page-date',date):null,el('h1','',title),desc?el('p','subtitle',desc):null);
  const head=add(el('div','page-head'),heading,actions.length?add(el('div','toolbar'),...actions):null);
  $('page').append(head);
}
function routeLink(name,cls){
  const view=PRESETS[name]??builtins[name];
  const link=add(el('a',cls),navIcon(name,view.icon),el('span','',view.title));
  link.href='#'+name;
  if(active===name)link.setAttribute('aria-current','page');
  return link;
}
function workspaceLinks(){
  const links=el('nav','workspace-links');
  links.setAttribute('aria-label','Быстрые переходы');
  for(const name of ['today','week','calendar'])links.append(routeLink(name,'workspace-link'));
  $('page').append(links);
}
function mobileNavigation(){
  const nav=$('mobile-navigation');
  nav.replaceChildren(...['home','today','tasks','calendar'].map(name=>routeLink(name,'mobile-link')));
}
const weekMonth=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'});
const timeOfDay=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
function addDays(date,days){
  const shifted=new Date(date);
  shifted.setDate(date.getDate()+days);
  return shifted;
}
function agendaItem(r){
  const task=r.kind==='Task';
  const label=task?'Срок':timeOfDay.format(new Date(r.data.start));
  const icon=navIcon(task?'tasks':'calendar','');
  return add(el('div',task?'agenda-row agenda-deadline':'agenda-row'),icon,
    button(r.title,()=>edit(r.kind,r),'link-btn'),el('span','agenda-time',label));
}
async function renderAgenda(grid,g){
  const panel=el('section','overview-agenda');
  panel.setAttribute('aria-labelledby','overview-agenda-title');
  const title=el('h2','','Расписание');title.id='overview-agenda-title';
  const month=el('span','agenda-month');
  const days=el('div','agenda-week'),summary=el('h3','agenda-date'),items=el('div','agenda-items');
  days.setAttribute('role','group');days.setAttribute('aria-label','Дни недели');
  let monday=dateFromKey(calendarBounds().weekStart),chosen=today();
  const previous=button('‹',()=>shiftWeek(-1),'icon-control'),next=button('›',()=>shiftWeek(1),'icon-control');
  previous.setAttribute('aria-label','Предыдущая неделя');
  next.setAttribute('aria-label','Следующая неделя');
  const reset=button('Сегодня',()=>{
    monday=dateFromKey(calendarBounds().weekStart);chosen=today();drawWeek();
  },'agenda-reset');
  const controls=add(el('div','agenda-controls'),month,add(el('div','agenda-actions'),reset,previous,next));
  const number=el('span','agenda-big-number'),label=el('span','agenda-big-label');
  const dateDisplay=add(el('div','agenda-big-date'),number,label);
  dateDisplay.setAttribute('aria-hidden','true');
  const week=add(el('div','agenda-week-pane'),title,dateDisplay,controls,days);
  const detail=add(el('div','agenda-detail'),summary,items);
  add(panel,week,detail);grid.append(panel);
  const grouped=new Map();
  let state='loading';
  function shiftWeek(delta){
    const shift=delta*7;
    monday=addDays(monday,shift);
    chosen=localDate(addDays(dateFromKey(chosen),shift).toISOString());
    drawWeek();
  }
  function drawItems(){
    const date=dateFromKey(chosen);
    number.textContent=date.getDate();
    label.textContent=fullDate.format(date);
    summary.textContent=fullDate.format(date);
    if(state==='loading'){items.replaceChildren(el('p','muted','Загрузка…'));return}
    if(state==='error'){items.replaceChildren(el('p','warning','Расписание недоступно.'));return}
    const records=grouped.get(chosen)??[];
    items.replaceChildren(...records.map(agendaItem));
    if(!records.length)items.append(el('p','empty',state==='partial'?'В загруженных данных событий и дедлайнов нет.':'Событий и дедлайнов нет.'));
    if(state==='partial')items.append(el('p','warning','Показана часть записей.'));
  }
  function drawWeek(){
    const middle=addDays(monday,3);
    month.textContent=weekMonth.format(middle).replace(/ г\.$/,'');
    days.replaceChildren(...weekdays.map((weekday,index)=>{
      const date=addDays(monday,index),dateKey=localDate(date.toISOString());
      const b=button('',()=>{
        chosen=dateKey;
        for(const day of days.children)day.setAttribute('aria-pressed',String(day===b));
        drawItems();
      },'agenda-day');
      b.setAttribute('aria-label',fullDate.format(date));
      b.setAttribute('aria-pressed',String(dateKey===chosen));
      if(dateKey===today())b.setAttribute('aria-current','date');
      if(grouped.has(dateKey))b.dataset.hasItems='true';
      return add(b,el('span','agenda-weekday',weekday),el('span','agenda-day-number',date.getDate()));
    }));
    drawItems();
  }
  drawWeek();
  try{
    const [events,tasks]=await Promise.all([readAll({kind:'Event'}),readAll({kind:'Task'})]);
    if(g!==generation)return;
    const eventRows=[...events.items].sort((a,b)=>Date.parse(a.data.start)-Date.parse(b.data.start));
    const taskRows=selectRows(tasks.items,{filters:openTasks});
    for(const record of [...eventRows,...taskRows]){
      const date=localDate(record.kind==='Task'?record.data.due_date:record.data.start);
      if(!date)continue;
      if(!grouped.has(date))grouped.set(date,[]);
      grouped.get(date).push(record);
    }
    state=events.partial||tasks.partial?'partial':'loaded';
    for(const [index,day] of Array.from(days.children).entries()){
      const date=localDate(addDays(monday,index).toISOString());
      if(grouped.has(date))day.dataset.hasItems='true';
    }
    drawItems();
  }catch{
    if(g===generation){state='error';drawItems()}
  }
}
async function renderPreset(name,g){const p=PRESETS[name],collection=collections.find(c=>c.id===studyCollectionId)??null;const opts={currency:financeCurrency,collection};const layout=presetLayout(name,opts);const actions=[];const create=(label,kind,data={},style='')=>button(label,()=>edit(kind,null,{data}),style);if(name==='projects')actions.push(create('+ Зона','Area'),create('+ Цель','Goal'),create('+ Проект','Project'));if(name==='routines')actions.push(create('+ Рутина','Routine'));if(name==='finance')actions.push(create('+ Расход','Expense',{currency:financeCurrency}),create('+ Доход','Income',{currency:financeCurrency}));if(name==='reviews')actions.push(create('+ Обзор','Review'),create('+ Показатель','Metric'));if(name==='integrations')actions.push(create('+ Документ контекста','ContextDocument',{status:'draft'}),create('+ Внешняя ссылка','ExternalReference',{status:'unverified'}),create('+ Состояние источника','IntegrationState',{status:'unknown'}));if(name==='study')actions.push(button('+ Таблица предметов',()=>edit('Collection',null,{title:'Предметы',data:{fields:SUBJECT_FIELDS}})));header(p.title,p.description,actions);if(name==='study'){const select=choice(collections.map(c=>[c.id,c.title]),collection?.id??'');select.setAttribute('aria-label','Учебная коллекция');select.addEventListener('change',()=>{studyCollectionId=select.value;void refresh()});const row=el('div','preset-controls');inputLabel(row,'Коллекция предметов',select);if(navPartial)row.append(el('small','muted','Список коллекций неполный.'));if(collection)row.append(button('Открыть коллекцию',()=>go('collection:'+collection.id)));$('page').append(row)}if(name==='finance'){const code=el('input');code.value=financeCurrency;code.maxLength=3;code.setAttribute('aria-label','Валюта');const row=el('div','preset-controls');inputLabel(row,'Валюта',code);row.append(button('Применить',()=>{const v=code.value.trim().toUpperCase();if(!/^[A-Z]{3}$/.test(v)){notify('Введите код валюты, например RUB.');return}financeCurrency=v;void refresh()}));$('page').append(row)}await renderLayout(layout,g)}
async function refresh(){const g=++generation;disposeOverview();active=route();configureQuickAdd();$('page').dataset.view=active.split(':')[0];$('page').replaceChildren(el('p','muted','Загрузка…'));$('page').setAttribute('aria-busy','true');listCache=new Map();try{if(!schema)schema=await api('schema');await loadNav();if(g!==generation)return;nav();mobileNavigation();$('page').replaceChildren();const [prefix,id]=active.split(':');if(prefix==='page'){const r=pages.find(x=>x.id===id)??(await api('get',{id})).record;if(g!==generation)return;if(r.kind!=='WorkspacePage'||r.archived_at)throw Object.assign(Error(),{code:'NOT_FOUND'});header(r.title,r.data.description,[button('Настроить',()=>edit('WorkspacePage',r))]);await renderLayout(r.data.layout,g)}else if(prefix==='collection'){const c=collections.find(x=>x.id===id)??(await api('get',{id})).record;if(g!==generation)return;if(c.kind!=='Collection'||c.archived_at)throw Object.assign(Error(),{code:'NOT_FOUND'});header(c.title,c.data.description,[button('Колонки',()=>edit('Collection',c)),button('+ Строка',()=>edit('CollectionRecord',null,{collection:c}),'primary')]);await renderLayout([block('table',c.title,{kind:'CollectionRecord',collection_id:c.id})],g)}else if(prefix==='area'){await renderArea(id,g)}else if(active==='collections'){header('Коллекции',builtins.collections.description,[button('+ Коллекция',()=>edit('Collection'),'primary')]);const b=el('div','block'),body=el('div','block-body');add(b,body);for(const r of collections)add(body,add(el('div','collection-card'),add(el('div'),button(r.title,()=>go('collection:'+r.id),'link-btn'),el('div','muted',`${r.data.fields.length} полей`)),button('Настроить',()=>edit('Collection',r))));if(!collections.length)body.append(el('p','empty','Нет коллекций.'));$('page').append(b)}else if(active==='records'){header('Все данные',builtins.records.description);const s=el('select');s.setAttribute('aria-label','Тип записи');for(const k of Object.keys(schema.system).filter(x=>x!=='CollectionRecord')){const o=el('option','',kindNames[k]??k);o.value=k;s.append(o)}const wrap=el('div','block-body');const archived=el('input');archived.type='checkbox';const archLabel=add(el('label'),archived,el('span','','Включить архив'));add($('page'),add(el('div','tools'),s,archLabel),wrap);const render=async()=>{wrap.replaceChildren();const k=s.value;const b=block('table',kindNames[k],{kind:k,...(archived.checked?{include_archived:true}:{})});await renderBlock(b,wrap,g)};s.addEventListener('change',()=>void render().catch(showError));archived.addEventListener('change',()=>void render().catch(showError));await render()}else if(active==='audit'){header('Журнал действий','Последние обращения к LifeOS. Исходные тексты запросов не журналируются.');await renderAudit(g)}else if(Object.hasOwn(PRESETS,active)){await renderPreset(active,g)}else{const p=builtins[active]??builtins.home;header(p.title,p.description);if(active==='home')workspaceLinks();await renderLayout(p.layout(),g)}}catch(e){if(g===generation){$('page').replaceChildren(el('p','warning',errorText(e)),button('Повторить чтение',()=>void refresh()))}}finally{if(g===generation)$('page').setAttribute('aria-busy','false')}}
const areaViews=new Map();
async function renderArea(id,g){
  const area=areas.find(record=>record.id===id);
  if(!area)throw Object.assign(Error(),{code:'NOT_FOUND'});
  const views=pages.filter(page=>page.area_id===id);
  const study=isStudyArea(area);
  const areaCollections=collections.filter(collection=>collection.area_id===id);
  const subjects=study?areaCollections.find(collection=>collection.title==='Предметы'):null;
  const actions=[
    button('Настроить зону',()=>edit('Area',area)),
    button('+ Коллекция',()=>edit('Collection',null,{area_id:id}))
  ];
  if(study&&!subjects)actions.unshift(button('Таблица предметов',()=>go('study')));
  header(area.title,area.data.description,actions);
  const view=views.find(page=>page.id===areaViews.get(id))??(areaViews.has(id)?null:views[0]);
  if(views.length){
    const choices=add(el('div','view-switch area-views'));
    choices.setAttribute('role','group');choices.setAttribute('aria-label','Виды зоны');
    for(const [key,title] of [['','Обзор зоны'],...views.map(page=>[page.id,page.title])]){
      const option=button(title,()=>{areaViews.set(id,key);void refresh()});
      option.setAttribute('aria-pressed',String((view?.id??'')===key));choices.append(option);
    }
    if(view)choices.append(button('Настроить вид',()=>edit('WorkspacePage',view)));
    $('page').append(choices);
  }
  if(view){await renderLayout(view.data.layout,g);return}
  if(subjects){
    const columns=[
      {field:'title',label:'Предмет'},
      {field:'data.state',label:'Статус',format:'badge'},
      {field:'data.points',label:'Баллы',format:'subject_score'},
      {field:'data.notes',label:'Заметки'}
    ];
    await renderLayout([
      block('table','Предметы',{kind:'CollectionRecord',collection_id:subjects.id},{key:'subjects',columns}),
      block('list','Задачи по учёбе',{kind:'Task',area_id:id},{key:'study_tasks'}),
      ...areaCollections.filter(c=>c.id!==subjects.id).slice(0,8).map((c,i)=>block('table',c.title,{kind:'CollectionRecord',collection_id:c.id},{key:'c_'+i}))
    ],g);
    return;
  }
  await renderLayout([
    block('list','Проекты',{kind:'Project',area_id:id},{span:1}),
    block('list','Цели',{kind:'Goal',area_id:id},{key:'goals',span:1}),
    block('list','Задачи',{kind:'Task',area_id:id},{key:'tasks'}),
    ...areaCollections.slice(0,9).map((c,i)=>block('table',c.title,{kind:'CollectionRecord',collection_id:c.id},{key:'c_'+i}))
  ],g);
}
async function renderWeek(grid,g){
  const board=el('section','wide week-board-block');
  board.setAttribute('aria-label','Доска недели');
  grid.append(board);
  board.append(el('p','muted','Загрузка…'));
  try{
    const result=await readAll({kind:'Task'});
    if(g!==generation)return;
    const {today:current,weekStart}=calendarBounds();
    const monday=dateFromKey(weekStart);
    const byDate=new Map(Array.from({length:7},(_,i)=>{
      const date=addDays(monday,i);
      return [localDate(date.toISOString()),{date,records:[]}];
    }));
    for(const task of result.items){
      if(task.data.status==='cancelled')continue;
      const key=[task.data.scheduled_at,task.data.due_date].map(localDate).find(date=>byDate.has(date));
      if(key)byDate.get(key).records.push(task);
    }
    const lanes=el('div','week-board');
    for(const [key,{date,records}] of byDate){
      const lane=el('section','week-lane');
      lane.setAttribute('aria-label',fullDate.format(date));
      if(key===current)lane.dataset.today='true';
      const name=el('span','week-day-label',weekdays[(date.getDay()+6)%7]);
      const number=el('span','week-day-number',date.getDate());
      const plus=addButton(()=>edit('Task',null,{data:{scheduled_at:scheduledDate(key)}}),'Добавить задачу на '+fullDate.format(date));
      lane.append(add(el('header','week-lane-head'),add(el('h2','week-day'),name,number),plus));
      if(!records.length)lane.append(el('p','week-free','Нет задач'));
      for(const record of records)lane.append(weekCard(record));
      lanes.append(lane);
    }
    board.replaceChildren();
    if(result.partial)board.append(el('p','warning','Показана часть задач.'));
    board.append(lanes);
  }catch(error){
    if(g===generation)board.replaceChildren(el('p','warning',errorText(error)));
  }
}
function scheduledDate(day){return dateFromKey(day).toISOString()}
function weekCard(record){
  const card=el('div','week-card');
  if(record.data.status==='done')card.dataset.done='true';
  const check=el('input');check.type='checkbox';check.checked=record.data.status==='done';
  check.setAttribute('aria-label','Выполнено: '+record.title);
  check.addEventListener('change',()=>void toggleTask(record,check.checked,check));
  const title=button(record.title,()=>edit('Task',record),'link-btn');
  add(card,check,title);
  if(['high','urgent'].includes(record.data.priority))card.append(el('small','week-priority',statusLabel(record.data.priority)));
  return card;
}
async function renderAudit(g){const root=el('div','block'),body=el('div','block-body');root.append(body);$('page').append(root);let cursor=null;const more=button('Загрузить ещё',()=>void load().catch(showError));const table=el('table','table'),thead=el('thead'),row=el('tr');for(const c of ['Время','Канал','Операция','Результат','ID запроса'])row.append(el('th','',c));thead.append(row);const tb=el('tbody');add(table,thead,tb);add(body,add(el('div','scroll'),table),more);async function load(){more.disabled=true;const res=await api('audit',{cursor,limit:30});if(g!==generation)return;for(const r of res.items){const tr=el('tr');for(const c of [r.started_at,r.channel,r.operation,r.outcome,r.id])tr.append(el('td','',display(c)));tb.append(tr)}cursor=res.next_cursor;more.disabled=!cursor;more.hidden=!cursor;if(!tb.children.length)body.append(el('p','empty','Журнал пуст.'))}await load()}
const viewModes={tasks:0,calendar:0};
async function renderLayout(layout,g){
  const grid=el('div','grid');
  $('page').append(grid);
  if(!layout.length&&active!=='week')grid.append(el('p','empty','На странице пока нет блоков.'));
  if(active==='home'){
    grid.classList.add('overview-root');
    const [tasks,inbox,projectBlock]=layout;
    const results=await Promise.allSettled(layout.map(block=>readAll(block.source)));
    if(g!==generation)return;
    const stats=layout.map((block,i)=>{
      const result=results[i].value;
      return {label:block.title,route:['tasks','inbox','projects'][i],
        count:result?selectRows(result.items,block).length:null,partial:result?.partial};
    });
    const slots=showOverview(grid,stats);
    await Promise.all([
      renderBlock(tasks,slots.tasks,g),renderAgenda(slots.agenda,g),
      renderBlock(inbox,slots.inbox,g),renderBlock(projectBlock,slots.projects,g)
    ]);
    return;
  }
  if(active==='week'){await renderWeek(grid,g);return}
  if(active==='today'){
    const [tasks,overdue]=layout;
    const isToday=record=>[record.data.scheduled_at,record.data.due_date].some(value=>localDate(value)===today());
    await Promise.all([
      renderBlock({...tasks,accept:isToday},grid,g),
      renderBlock({...overdue,accept:record=>!isToday(record)},grid,g)
    ]);
    return;
  }
  if(active==='tasks'){await renderBlock(layout[0],grid,g);return}
  if(active==='calendar'){
    const view=active;
    const labels=view==='tasks'?['Список','Доска']:['События','Дедлайны'];
    const switcher=el('div','view-switch');
    switcher.setAttribute('role','group');switcher.setAttribute('aria-label','Представление');
    const panes=layout.map(()=>el('div','switch-pane'));
    const controls=labels.map((label,index)=>button(label,()=>select(index)));
    function select(index){
      viewModes[view]=index;
      for(const [i,pane] of panes.entries()){
        pane.hidden=i!==index;controls[i].setAttribute('aria-pressed',String(i===index));
      }
    }
    grid.classList.add('grid-switch');add(switcher,...controls);add(grid,switcher,...panes);select(viewModes[view]);
    await Promise.all(layout.map((b,i)=>renderBlock(b,panes[i],g)));
    return;
  }
  await Promise.all(layout.map(b=>renderBlock(b,grid,g)));
}
function safeUrl(v){try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}}
function columnsFor(b,c){if(b.columns?.length)return b.columns;const fields=c?.data.fields??Object.entries(schema.system[b.source.kind]??{}).map(([key,v])=>({key,...v,label:labels[key]??key}));return [{field:'title',label:'Название'},...fields.filter(f=>!['fields','layout','relations'].includes(f.type)&&(c||!['body','description','notes'].includes(f.key))).map(f=>({field:'data.'+f.key,label:f.label??f.key,...(f.key==='progress'?{format:'progress'}:['status','select'].includes(f.type)?{format:'badge'}:{})})),...(b.formulas??[]).map(f=>({field:'calc.'+f.key,label:f.label}))]}
function fieldLabel(path,cols){return cols.find(c=>c.field===path)?.label??labels[path?.split('.')[1]]??path??''}
function cell(r,c,b,defs){const v=getValue(r,c.field,b.formulas);if(c.format==='subject_score'){
  const wrap=el('span','subject-score');
  add(wrap,el('strong','',v==null?'—':fmt(v)),r.data.maximum!=null?el('span','muted',' / '+fmt(r.data.maximum)):null);
  return wrap;
}if(b.key==='subjects'&&c.field==='data.state'){
  const chip=el('span','subject-state',display(v));
  chip.dataset.state=({'Не начато':'pending','В процессе':'progress','Закрыт':'closed'})[v]??'pending';
  return chip;
}if(c.format==='money'&&c.field==='data.amount_minor')return el('span','',moneyFormat(v,r.data.currency));if(c.field==='title')return button(r.title,()=>edit(r.kind,r),'link-btn');const def=defs.find(x=>'data.'+x.key===c.field);if(def?.type==='url'&&typeof v==='string'&&safeUrl(v)){const a=el('a','',v);a.href=safeUrl(v);a.target='_blank';a.rel='noopener noreferrer';return a}if(def?.type==='relation'&&typeof v==='string')return button(v,async()=>{try{const x=await api('get',{id:v});edit(x.record.kind,x.record)}catch(e){showError(e)}},'link-btn');if(c.format==='progress'&&typeof v==='number'){const p=el('progress');p.max=100;p.value=Math.min(100,Math.max(0,v));p.setAttribute('aria-label',`${fmt(v)}%`);return add(el('div','progress'),p,el('span','',fmt(v)+'%'))}if(c.format==='percent'&&typeof v==='number')return el('span','',fmt(v)+'%');if(c.format==='badge'||def?.type==='status'||def?.type==='select')return el('span','pill',statusLabel(v)??display(v));return el('span','',display(v))}
function mountBlockSearch(tools,input){
  if(active!=='home'&&tools.closest('[data-type]').dataset.type==='table'){tools.append(input);return}
  input.hidden=true;
  const toggle=button('',()=>{
    input.hidden=!input.hidden;
    toggle.setAttribute('aria-expanded',String(!input.hidden));
    if(!input.hidden){input.focus();return}
    input.value='';
    input.dispatchEvent(new Event('input'));
  },'search-toggle');
  toggle.setAttribute('aria-label',input.getAttribute('aria-label'));
  toggle.setAttribute('aria-expanded','false');
  input.id='search-'+tools.closest('[data-block]').dataset.block;
  toggle.setAttribute('aria-controls',input.id);
  toggle.append(svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'}));
  toggle.firstChild.append(svg('path',{d:'M16 16l5 5 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0'}));
  input.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    toggle.click();
    toggle.focus();
  });
  add(tools,input,toggle);
}
async function renderBlock(b,grid,g){const wrap=el('article','block'+(b.span===1?'':' wide')),head=el('div','block-head'),body=el('div','block-body'),tools=el('div','tools');wrap.dataset.block=b.key;wrap.dataset.type=b.type;if(active==='calendar')head.classList.add('calendar-tools');else head.append(el('h2','',b.title));head.append(tools);add(wrap,head,body);grid.append(wrap);if(b.type==='text'){body.append(el('p','text-block',b.text));return}body.append(el('p','muted','Загрузка…'));try{const c=b.source.collection_id?(collections.find(x=>x.id===b.source.collection_id)??(await api('get',{id:b.source.collection_id})).record):null;if(c?.archived_at)throw Object.assign(Error(),{code:'COLLECTION_ARCHIVED'});const res=await readAll(b.source);if(g!==generation||!wrap.isConnected)return;const defs=c?.data.fields??Object.entries(schema.system[b.source.kind]??{}).map(([key,v])=>({key,...v}));let config={...b},query='',page=0;const cols=columnsFor(b,c);const journal=active==='journal'&&b.key==='entries';const render=()=>{body.replaceChildren();if(res.note)body.append(el('p','muted plan-note',res.note));let rows=selectRows(res.items,config);if(b.accept)rows=rows.filter(b.accept);if(query)rows=rows.filter(r=>[r.title,...Object.values(r.data)].some(v=>typeof v==='string'&&v.toLocaleLowerCase().includes(query.toLocaleLowerCase())));if(res.partial)body.append(el('p','warning',`Частичная выборка (${res.items.length} записей). Фильтры и статистика относятся только к загруженным данным.`));if(journal)journalView(body,rows);else if(b.type==='table')tableView(body,rows,cols,config,defs,page,p=>{page=p;render()},f=>{config={...config,sort:{field:f,direction:config.sort?.field===f&&config.sort.direction==='asc'?'desc':'asc'}};page=0;render()});else if(b.type==='list')listView(body,rows,query?'По этому запросу ничего нет.':({home_tasks:'Открытых задач нет.',inbox:'Входящие разобраны.',projects:'Активных проектов пока нет.',selected:'В плане пока нет задач.',events:'Нет запланированных событий.'})[b.key],b.key==='home_tasks'?6:25);else if(b.type==='board')boardView(body,rows,config);else if(b.type==='calendar')calendarView(body,rows,config);else if(b.type==='cards')cardView(body,rows,config);else if(b.type==='chart')chartView(body,rows,config);};if(['table','list','board'].includes(b.type)){const input=el('input');input.type='search';input.placeholder='Найти…';input.setAttribute('aria-label','Поиск в '+b.title);input.addEventListener('input',()=>{query=input.value;page=0;render()});mountBlockSearch(tools,input)}if(['table','list','board','calendar'].includes(b.type)&&!b.source.plan_scope&&!(active==='inbox'||active==='today'&&b.key==='overdue')){const addRecord=addButton(()=>{const data=active==='today'&&b.source.kind==='Task'?{scheduled_at:scheduledDate(today())}:{};for(const f of b.filters??[]){if(f.field.startsWith('data.')&&f.op==='eq')data[f.field.slice(5)]=f.value}if(b.source.kind==='DailyPlan')data.date=calendarBounds().today;if(b.source.kind==='WeeklyPlan')data.week_start=calendarBounds().weekStart;void edit(b.source.kind,null,{collection:c,area_id:b.source.area_id,project_id:b.source.project_id,data})},'Добавить в «'+b.title+'»');tools.append(addRecord)}render();if(active==='calendar'&&b.type==='calendar'){body.querySelector('.table-footer .toolbar')?.append(...tools.children);head.remove()}}catch(e){body.replaceChildren(el('p','warning',errorText(e)))}}
function tableView(body,rows,cols,b,defs,page,onPage,onSort){if(b.group_by)rows=groupRows(rows,b).flatMap(x=>x[1]);const t=el('table','table'),h=el('thead'),tr=el('tr');for(const c of cols){const th=el('th');if(c.width)th.setAttribute('width',c.width);th.scope='col';th.setAttribute('aria-sort',b.sort?.field===c.field?(b.sort.direction==='asc'?'ascending':'descending'):'none');th.append(button((c.label??fieldLabel(c.field,cols))+(b.sort?.field===c.field?(b.sort.direction==='asc'?' ↑':' ↓'):''),()=>onSort(c.field)));tr.append(th)}const editTh=el('th','', 'Действия');editTh.scope='col';tr.append(editTh);h.append(tr);const tb=el('tbody'),per=25;let lastGroup=Symbol();for(const r of rows.slice(page*per,(page+1)*per)){if(b.group_by){const group=display(getValue(r,b.group_by,b.formulas));if(group!==lastGroup){lastGroup=group;const th=el('th','group-header',group);th.colSpan=cols.length+1;th.scope='rowgroup';tb.append(add(el('tr'),th))}}const row=el('tr');for(const c of cols)row.append(add(el('td'),cell(r,c,b,defs)));row.append(add(el('td'),button(r.archived_at?'В архиве':'Изменить',()=>edit(r.kind,r))));tb.append(row)}add(t,h,tb);body.append(add(el('div','scroll'),t));if(!rows.length)body.append(el('p','empty','Нет записей.'));if(rows.length<=per&&page===0)return;const foot=el('div','table-footer'),prev=button('←',()=>onPage(page-1)),next=button('→',()=>onPage(page+1));prev.disabled=page===0;next.disabled=(page+1)*per>=rows.length;add(foot,el('small','muted',`${rows.length?Math.min(page*per+1,rows.length):0}–${Math.min((page+1)*per,rows.length)} из ${rows.length}`),add(el('div','toolbar'),prev,next));body.append(foot)}
async function toggleTask(r,checked,input){if(saving||pending){input.checked=!checked;notify('Завершите предыдущую операцию.');if(pending&&!$('modal').open)$('modal').showModal();return}input.disabled=true;saving=true;const args={id:r.id,expected_revision:r.revision,mutation_key:key(),data:{status:checked?'done':'todo',completed_at:checked?new Date().toISOString():null}};try{await api('update',args);notify('Задача обновлена.');await refresh()}catch(e){input.checked=!checked;input.disabled=false;showError(e);if(['NETWORK_UNKNOWN','OUTCOME_UNKNOWN'].includes(e.code)){ $('modal-title').textContent='Неизвестный результат';$('form-body').replaceChildren(el('p','',r.title));showPending('update',args,()=>void refresh(),e);if(!$('modal').open)$('modal').showModal()}}finally{saving=false}}
function listView(body,rows,empty='Нет записей.',step=25){
  if(!rows.length){body.append(el('p','empty',empty));return}
  let shown=0;const list=el('div','record-stack'),more=button('Показать ещё',()=>render());
  add(body,list,more);
  function render(){
    for(const r of rows.slice(shown,shown+step)){
      const task=r.kind==='Task',line=el('div',task?'task':'record-list');
      if(task){
        const check=el('input');check.type='checkbox';check.checked=r.data.status==='done';
        check.disabled=r.data.status==='cancelled';check.setAttribute('aria-label','Выполнено: '+r.title);
        check.addEventListener('change',()=>void toggleTask(r,check.checked,check));line.append(check);
      }
      const details=el('div','record-details'),date=r.data.due_date??r.data.date??r.data.start??r.data.next_date;
      add(details,button(r.title,()=>edit(r.kind,r),'link-btn'+(r.data.status==='done'?' done':'')));
      if(date){
        const value=localDate(date),label=value?monthDay.format(dateFromKey(value)):date;
        const time=typeof date==='string'&&date.includes('T')?new Date(date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'';
        const metadata=el('time','muted',time?label+' · '+time:label);
        metadata.dateTime=date;
        if(task&&value&&value<today()&&!['done','cancelled'].includes(r.data.status)){
          metadata.classList.add('overdue');
          metadata.title='Просрочено';
          metadata.setAttribute('aria-label',label+', просрочено');
        }
        details.append(metadata);
      }
      line.append(details);
      if(r.kind==='Capture'&&r.data.body&&r.data.body!==r.title)details.append(el('span','capture-preview',r.data.body));
      if(r.kind==='Goal'&&typeof r.data.progress==='number')line.append(el('span','muted',fmt(r.data.progress)+'%'));
      if(r.data.status&&(!task||!['done','todo'].includes(r.data.status))){
        const badge=el('span','pill',statusLabel(r.data.status));
        badge.dataset.status=r.data.status;line.append(badge);
      }
      list.append(line);
    }
    shown+=step;more.hidden=shown>=rows.length;
  }
  render();
}
function journalView(body,rows){
  if(!rows.length){body.append(el('p','empty','Нет записей.'));return}
  const feed=el('div','journal-feed');
  let shown=0;
  const more=button('Показать ещё',appendEntries);
  add(body,feed,more);
  function appendEntries(){
    for(const record of rows.slice(shown,shown+15)){
      const value=record.data.date;
      const date=el('time','journal-date',value?fullDate.format(dateFromKey(value)):'');
      if(value)date.dateTime=value;
      const title=button(record.title,()=>edit(record.kind,record),'link-btn');
      feed.append(add(el('article','journal-entry'),date,add(el('h3'),title),el('p','journal-excerpt',record.data.body??'')));
    }
    shown+=15;more.hidden=shown>=rows.length;
  }
  appendEntries();
}
function boardView(body,rows,b){const board=el('div','board');for(const [group,items] of groupRows(rows,b)){const lane=el('div','lane');lane.append(add(el('h3'),el('span','',statusLabel(group)),el('small','',items.length)));for(const r of items)lane.append(add(el('div','ticket'),button(r.title,()=>edit(r.kind,r),'link-btn'),el('div','muted',r.data.due_date??'')));board.append(lane)}body.append(rows.length?board:el('p','empty','Нет записей.'))}
function calendarView(body,rows,b){let month=new Date();month.setDate(1);const ctl=el('div','table-footer'),caption=el('strong'),scroll=el('div','scroll');add(ctl,caption,add(el('div','toolbar'),button('←',()=>shift(-1)),button('Сегодня',()=>{month=new Date();month.setDate(1);draw()}),button('→',()=>shift(1))));add(body,ctl,scroll);function shift(n){month.setMonth(month.getMonth()+n);draw()}function draw(){caption.textContent=month.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});const grid=el('div','calendar');grid.setAttribute('aria-label',caption.textContent);for(const d of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])grid.append(el('div','weekday',d));const start=new Date(month);start.setDate(1-(month.getDay()+6)%7);const map=new Map();for(const r of rows){const d=localDate(getValue(r,b.date_field,b.formulas));if(d){if(!map.has(d))map.set(d,[]);map.get(d).push(r)}}for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const iso=localDate(d.toISOString()),cell=el('div','day'+(d.getMonth()!==month.getMonth()?' out':'')+(iso===today()?' today':''));if(d.getDay()%6===0)cell.classList.add('weekend');const day=el('time','calendar-date',d.getDate());day.dateTime=iso;cell.append(day);for(const r of map.get(iso)??[]){const v=getValue(r,b.date_field,b.formulas),clock=typeof v==='string'&&v.includes('T')?new Date(v).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})+' ':'';cell.append(button(clock+r.title,()=>edit(r.kind,r)))}grid.append(cell)}scroll.replaceChildren(grid)}draw()}
const moneyCurrency=b=>b.value_field==='data.amount_minor'&&(b.aggregation??'count')!=='count'?b.filters?.find(f=>f.field==='data.currency'&&f.op==='eq')?.value:null;
const valueLabel=(v,b)=>moneyCurrency(b)?moneyFormat(v,moneyCurrency(b)):fmt(v);
const plurals=new Intl.PluralRules('ru-RU');
const recordLabel=count=>({one:'запись',few:'записи',many:'записей',other:'записи'})[plurals.select(count)];
function cardView(body,rows,b){body.append(el('div','stat',valueLabel(aggregate(rows,b),b)),el('p','muted',new Intl.NumberFormat('ru-RU').format(rows.length)+' '+recordLabel(rows.length)))}
function svg(tag,attrs={},text){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n}
function chartView(body,rows,b){const values=groupRows(rows,b).map(([k,v])=>[k,aggregate(v,b)]).filter(x=>x[1]!==null);if(!values.length){body.append(el('p','empty','Недостаточно данных.'));return}const data=values.slice(0,40);if(values.length>40)body.append(el('p','warning','Показаны первые 40 групп.'));const max=Math.max(0,...data.map(x=>x[1])),min=Math.min(0,...data.map(x=>x[1])),range=max-min||1;const s=svg('svg',{viewBox:'0 0 640 230',class:'chart-svg',role:'img','aria-label':b.title});const x=i=>50+(i+.5)*570/data.length,y=v=>190-(v-min)/range*160;for(let i=0;i<=4;i++){const v=min+i*range/4;s.append(svg('line',{x1:50,x2:620,y1:y(v),y2:y(v),class:'axis'}),svg('text',{x:45,y:y(v)+3,'text-anchor':'end'},valueLabel(v,b)))}if(b.chart_type==='line'){s.append(svg('polyline',{points:data.map((d,i)=>`${x(i)},${y(d[1])}`).join(' '),class:'series'}));data.forEach((d,i)=>s.append(add(svg('circle',{cx:x(i),cy:y(d[1]),r:3}),svg('title',{},d[0]+': '+valueLabel(d[1],b)))))}else data.forEach((d,i)=>s.append(add(svg('rect',{x:x(i)-Math.min(22,210/data.length),y:Math.min(y(0),y(d[1])),width:Math.min(44,420/data.length),height:Math.max(1,Math.abs(y(0)-y(d[1]))),rx:2,fill:'var(--accent)'}),svg('title',{},d[0]+': '+valueLabel(d[1],b)))));data.forEach((d,i)=>{if(i%Math.ceil(data.length/6)===0)s.append(svg('text',{x:x(i),y:207,'text-anchor':'middle'},d[0].slice(0,12)))});body.append(s);const details=el('details');details.append(el('summary','','Данные графика'+(moneyCurrency(b)?' · '+moneyCurrency(b):'')));for(const [label,v] of data)details.append(add(el('div','table-footer'),el('span','',label),el('strong','',valueLabel(v,b))));body.append(details)}
function inputLabel(root,label,input){if(!input.hasAttribute('aria-label'))input.setAttribute('aria-label',label);const l=el('label');add(l,el('span','',label),input);root.append(l);return input}
function choice(options,value,nullable=true){const s=el('select');if(nullable){const o=el('option','','—');o.value='';s.append(o)}for(const v of options){const [id,label]=Array.isArray(v)?v:[v,statusLabel(v)];const o=el('option','',label);o.value=id;s.append(o)}if(value!=null&&!Array.from(s.options).some(o=>o.value===String(value))){const o=el('option','',String(value));o.value=String(value);s.append(o)}s.value=value==null?'':String(value);return s}
function jsonEditor(root,label,value,kind){const t=el('textarea');t.rows=8;t.spellcheck=false;t.value=JSON.stringify(value??[],null,2);inputLabel(root,label+' (JSON)',t);const helper=el('div','tools');if(kind==='fields'){const name=el('input');name.placeholder='Название поля';name.setAttribute('aria-label','Название нового поля');const type=choice(schema.custom_types,'text',false);type.setAttribute('aria-label','Тип нового поля');const fieldKey=el('input');fieldKey.placeholder='field_key';fieldKey.setAttribute('aria-label','Ключ нового поля');const extra=el('input');extra.placeholder='Варианты через запятую / тип связи';extra.setAttribute('aria-label','Варианты или тип связи');const append=button('Добавить поле',()=>{try{const fields=JSON.parse(t.value);if(!Array.isArray(fields)||!name.value.trim()||!/^[a-z][a-z0-9_]{0,47}$/.test(fieldKey.value))throw Error('Введите название и латинский ключ');if(fields.some(f=>f.key===fieldKey.value))throw Error('Ключ уже существует');const f={key:fieldKey.value,label:name.value,type:type.value};if(['select','status','multi_select'].includes(f.type))f.options=extra.value.split(',').map(s=>s.trim()).filter(Boolean);if(f.type==='relation')f.target=extra.value.trim();t.value=JSON.stringify([...fields,f],null,2);name.value='';fieldKey.value='';extra.value='';$('form-error').textContent=''}catch(e){$('form-error').textContent=e.message}});add(helper,name,fieldKey,type,extra,append);root.append(el('small','muted','Существующие ключи и типы сохраняются; можно менять названия, порядок и добавлять поля/варианты.'))}else{const typ=choice(COMPONENTS,'table',false);typ.setAttribute('aria-label','Тип блока');const sources=Object.keys(schema.system).filter(x=>!['WorkspacePage','CollectionRecord'].includes(x)).map(k=>[k,kindNames[k]??k]);for(const c of collections)sources.push(['collection:'+c.id,c.title]);const src=choice(sources,'Task',false);src.setAttribute('aria-label','Источник блока');const name=el('input');name.placeholder='Заголовок блока';name.setAttribute('aria-label','Заголовок блока');const append=button('Добавить блок',()=>{try{const a=JSON.parse(t.value);if(!Array.isArray(a))throw Error('Ожидается массив блоков');const type=typ.value,coll=collections.find(c=>'collection:'+c.id===src.value),source=coll?{kind:'CollectionRecord',collection_id:coll.id}:{kind:src.value};const f=coll?.data.fields??Object.entries(schema.system[source.kind]??{}).map(([key,v])=>({key,...v}));const choose=(types,fallback)=>{const a=f.find(x=>types.includes(x.type));return a?'data.'+a.key:fallback};const b=type==='text'?{key:'b_'+crypto.randomUUID().slice(0,8),type,title:name.value.trim()||'Текст',span:2,text:''}:{key:'b_'+crypto.randomUUID().slice(0,8),type,title:name.value.trim()||coll?.title||kindNames[source.kind],span:2,source};if(type==='board')b.group_by=choose(['status','select','checkbox'],'title');if(type==='calendar')b.date_field=choose(['date','datetime'],'created_at');if(type==='chart'){b.group_by=choose(['status','select'],'title');b.aggregation='count';b.chart_type='bar'}if(type==='cards'){b.aggregation='count';b.span=1}const next=[...a,b];validateLayout(next,Object.keys(schema.system));t.value=JSON.stringify(next,null,2);name.value='';$('form-error').textContent=''}catch(e){$('form-error').textContent=e.message}});add(helper,typ,src,name,append);root.append(el('small','muted','Порядок блоков определяется массивом. Настройки колонок, фильтров, группировок и формул — через JSON или GPT.'))}root.append(helper);return ()=>JSON.parse(t.value)}
function addButton(action,label){
  const b=button('+',action,'add-record');
  b.setAttribute('aria-label',label);b.title=label;
  return b;
}
function quickAddContext(){
  if(['today','week','tasks'].includes(active))return ['Task','Добавить задачу',active==='tasks'?{}:{scheduled_at:scheduledDate(today())}];
  if(active==='journal')return ['JournalEntry','Добавить запись в дневник',{}];
  return ['Capture','Добавить запись',{}];
}
function configureQuickAdd(){
  const capture=$('capture'),[,label]=quickAddContext();
  capture.hidden=active==='calendar';
  capture.setAttribute('aria-label',label);capture.title=label;
}
function localDateTime(value){
  if(!value)return '';
  const d=new Date(value);
  if(!Number.isFinite(+d))return '';
  const pad=n=>String(n).padStart(2,'0');
  return localDate(value)+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
}
function moveCapture(record){
  const operationKey='capture_task_'+record.id;
  const text=record.data.body;
  const data={description:text.slice(0,8000),status:'todo'};
  if(text.length>8000)data.notes=text.slice(8000);
  const args={kind:'Task',mutation_key:operationKey,title:record.title,data,area_id:record.area_id,project_id:record.project_id};
  void saveMutation('create',args,()=>{
    notify('Задача создана. Переношу исходную запись в архив…');
    if(!$('modal').open)$('modal').showModal();
    void saveMutation('archive',{id:record.id,expected_revision:record.revision,mutation_key:'capture_archive_'+record.id+'_'+record.revision},()=>{
      notify('Запись перенесена в задачи.');void refresh();
    });
  });
}
function editorField(root,k,def,val){const label=def.label??labels[k]??k;if(['fields','layout'].includes(def.type))return jsonEditor(root,label,val,def.type);let i,read;if(['select','status'].includes(def.type)){i=choice(def.options,val,!def.required);read=()=>i.value||null}else if(def.type==='multi_select'){i=el('select');i.multiple=true;i.size=Math.min(6,def.options.length);for(const v of def.options){const o=el('option','',v);o.value=v;o.selected=(val??[]).includes(v);i.append(o)}read=()=>Array.from(i.selectedOptions,o=>o.value)}else if(def.type==='checkbox'){i=choice([['true','Да'],['false','Нет']],val);read=()=>i.value===''?null:i.value==='true'}else if(def.type==='relation'){const targets=def.target==='Area'?areas:def.target==='Project'?projects:null;if(targets?.length&&!navPartial){i=choice(targets.map(x=>[x.id,x.title]),val);read=()=>i.value||null}else{i=el('input');i.value=val??'';i.placeholder='los_…';read=()=>i.value.trim()||null}}else if(def.type==='relations'){i=el('textarea');i.value=(val??[]).join('\n');i.placeholder='Один ID на строку';read=()=>i.value.split(/[\s,]+/).filter(Boolean)}else if(def.type==='datetime'){
  i=el('input');i.type='datetime-local';
  const original=localDateTime(val);i.value=original;
  read=()=>{
    if(!i.value)return null;
    if(val&&i.value===original)return val;
    const d=new Date(i.value);
    if(!Number.isFinite(+d)||localDateTime(d.toISOString())!==i.value)throw Error('Проверьте дату и время.');
    return d.toISOString();
  };
}else if(['integer','number','rating'].includes(def.type)){i=el('input');i.type='number';i.step=def.type==='number'?'any':'1';if(def.min!==undefined)i.min=def.min;if(def.max!==undefined)i.max=def.max;if(def.type==='rating'){i.min=1;i.max=10}i.value=val??'';read=()=>i.value===''?null:Number(i.value)}else if(def.type==='text'&&(def.max??4000)>1000){i=el('textarea');i.value=val??'';i.maxLength=def.max??4000;read=()=>i.value||null}else{i=el('input');i.type=def.type==='date'?'date':def.type==='url'?'url':'text';i.value=val??'';if(def.type==='currency'){i.placeholder='RUB';i.maxLength=3}if(def.max)i.maxLength=def.max;read=()=>i.value||null}i.required=!!def.required;inputLabel(root,label,i);return read}
function setBusy(value){saving=value;for(const b of $('form-actions').querySelectorAll('button'))b.disabled=value;$('close').disabled=value}
function showPending(op,args,onSuccess,e){pending={op,args,onSuccess};const actions=$('form-actions');actions.replaceChildren(button('Повторить тот же запрос',()=>void saveMutation(op,args,onSuccess),'primary'),button('Сверил, закрыть без повтора',()=>{if(confirm('Подтвердите, что результат проверен по записи или истории. Операция не будет повторена.')){pending=null;$('modal').close();void refresh()}}),button('Закрыть',()=>$('modal').close()));$('form-error').textContent=errorText(e)+' Повтор использует тот же ключ и аргументы. Перед повтором сверьте запись и историю. Ключ: '+args.mutation_key;}
async function saveMutation(op,args,onSuccess){if(saving)return;setBusy(true);$('form-error').textContent='';try{const r=await api(op,args);pending=null;setBusy(false);$('modal').close();notify(r.replayed?'Повтор подтверждён: запись уже сохранена.':'Изменения сохранены.');if(onSuccess)onSuccess(r.record);else await refresh()}catch(e){setBusy(false);$('form-error').textContent=errorText(e);if(['NETWORK_UNKNOWN','OUTCOME_UNKNOWN'].includes(e.code)){showPending(op,args,onSuccess,e)}else{pending=null;if(e.code==='REVISION_CONFLICT')$('form-actions').querySelectorAll('button[type=submit]').forEach(x=>x.disabled=true)}}}
async function edit(kind,record=null,defaults={}){if(saving)return;if(pending){notify('Есть операция с неизвестным результатом. Откройте прежнюю форму для повтора или сверьте журнал и подтвердите сброс.');if(!$('modal').open)$('modal').showModal();return}if(!schema)return;try{let c=defaults.collection;if(kind==='CollectionRecord'&&!c){const id=record?.collection_id;c=collections.find(x=>x.id===id)??(await api('get',{id})).record}const root=$('form-body'),actions=$('form-actions');root.replaceChildren();actions.replaceChildren();$('form-error').textContent='';$('modal-title').textContent=record?'Изменить запись':'Новая запись · '+(kindNames[kind]??kind);const title=el('input');title.value=record?.title??defaults.title??'';title.required=kind!=='Capture';title.maxLength=300;const compact=['Task','Capture'].includes(kind);
$('modal').classList.toggle('quick-editor',compact);
const extras=el('details','editor-extras');
extras.append(el('summary','','Дополнительно'));
const highlights=el('div','editor-options');
if(kind==='Task'){
  $('modal-title').textContent=record?'Задача':'Новая задача';
  title.placeholder='Что нужно сделать?';
  inputLabel(root,'Название',title);
}else if(kind==='Capture'){
  $('modal-title').textContent=record?'Входящая запись':'Новая запись';
  inputLabel(extras,'Название (необязательно)',title);
}else inputLabel(root,'Название',title);
let defs=kind==='CollectionRecord'?Object.fromEntries(c.data.fields.map(f=>[f.key,f])):schema.system[kind];const readers={};const isMoney=['Expense','Income'].includes(kind);const planTasks=['DailyPlan','WeeklyPlan'].includes(kind)?await readAll({kind:'Task'}):null;for(const [k,d] of Object.entries(defs)){const defaultValue=Object.hasOwn(defaults.data??{},k)?defaults.data[k]:kind==='WeeklyPlan'&&k==='week_start'?calendarBounds().weekStart:isMoney&&k==='currency'?financeCurrency:kind==='WorkspacePage'&&k==='layout'?defaults.layout:kind==='Capture'&&k==='status'?'new':kind==='Task'&&k==='status'?'todo':['Expense','Income','JournalEntry','Metric','Decision','DailyPlan'].includes(kind)&&k==='date'?today():undefined;const val=record?record.data[k]:defaultValue;if(kind==='AutomationRun'&&k==='finished_at'){root.append(el('p','muted','Время завершения (сервер): '+display(val)));continue}if(isMoney&&k==='amount_minor'){const amount=el('input');amount.inputMode='decimal';amount.required=true;amount.placeholder='850,00';amount.value=minorToMajorInput(val,record?.data.currency??defaults.data?.currency??financeCurrency);inputLabel(root,'Сумма (в основных единицах валюты)',amount);root.append(el('small','muted','Например, 850,00 RUB — 850 рублей. Смена валюты не выполняет конвертацию.'));readers[k]=()=>majorToMinor(amount.value,(readers.currency?.()??record?.data.currency??defaults.data?.currency??financeCurrency).trim().toUpperCase())}else if(k==='task_ids'&&planTasks){const current=val??[];const opts=new Map(planTasks.items.map(t=>[t.id,t.title]));for(const id of current)if(!opts.has(id))opts.set(id,id+' (вне выборки или архив)');const select=el('select');select.multiple=true;select.size=8;for(const [id,title] of opts){const o=el('option','',title);o.value=id;o.selected=current.includes(id);select.append(o)}inputLabel(root,'Задачи плана (множественный выбор)',select);if(planTasks.partial)root.append(el('small','muted','Показана часть задач. Остальные можно указать через GPT по ID.'));readers[k]=()=>{const selected=Array.from(select.selectedOptions,o=>o.value);return [...current.filter(id=>selected.includes(id)),...selected.filter(id=>!current.includes(id))]}}else{
  if(kind==='Capture'&&k==='status'){if(!record)readers[k]=()=> 'new';continue}
  const target=kind==='Task'?k==='description'?root:['due_date','scheduled_at','priority'].includes(k)?highlights:extras:kind==='Capture'&&k!=='body'?extras:root;
  readers[k]=editorField(target,k,d,val);
}}if(isMoney){const read=readers.currency;readers.currency=()=>read()?.trim().toUpperCase()??null}const initial=record?Object.fromEntries(Object.entries(readers).map(([k,read])=>[k,JSON.stringify(read())])):{};const area=choice(areas.map(a=>[a.id,a.title]),record?.area_id??defaults.area_id),proj=choice(projects.map(p=>[p.id,p.title]),record?.project_id??defaults.project_id);const row=el('div','form-row');inputLabel(row,'Зона',area);inputLabel(row,'Проект',proj);if(compact){extras.append(row);if(highlights.children.length)root.append(highlights);root.append(extras)}else root.append(row);if(record){(compact?extras:root).append(el('p','muted',`${record.id} · ревизия ${record.revision}${record.archived_at?' · архив':''}`));const archive=button(record.archived_at?'Восстановить':'В архив',()=>{if(confirm(record.archived_at?'Восстановить запись?':'Архивировать запись? История будет сохранена.'))void saveMutation(record.archived_at?'restore':'archive',{id:record.id,expected_revision:record.revision,mutation_key:key()},()=>{if(['WorkspacePage','Area','Collection'].includes(kind))go('home');else void refresh()})},'danger');if(kind==='AutomationRun'&&record.data.status==='running')archive.disabled=true;actions.append(archive,button('История',async()=>{try{const r=await api('history',{id:record.id,limit:10});const old=root.querySelector('details.history');old?.remove();const d=el('details','history');d.open=true;d.append(el('summary','','Последние изменения'));for(const x of r.items)d.append(el('pre','text-block',JSON.stringify({revision:x.revision,before:x.before,after:x.after},null,2)));root.append(d)}catch(e){$('form-error').textContent=errorText(e)}}))}if(kind==='Capture'&&record&&!record.archived_at&&record.data.status!=='processed'){
  actions.append(button('Перенести в задачи',()=>moveCapture(record)));
}
actions.append(button('Отмена',()=>$('modal').close()));const submit=el('button','primary','Сохранить');submit.type='submit';submit.disabled=!!record?.archived_at||(kind==='AutomationRun'&&!!record&&record.data.status!=='running');actions.append(submit);editorSubmit=()=>{try{const data={};for(const [k,reader] of Object.entries(readers)){const v=reader();if(record){if(JSON.stringify(v)!==initial[k])data[k]=v}else if(v!==null)data[k]=v}if(kind==='WorkspacePage'&&Object.hasOwn(data,'layout'))validateLayout(data.layout,Object.keys(schema.system));const args={mutation_key:key()};if(record){Object.assign(args,{id:record.id,expected_revision:record.revision});if(title.value!==record.title)args.title=title.value;if(Object.keys(data).length)args.data=data;if((area.value||null)!==record.area_id)args.area_id=area.value||null;if((proj.value||null)!==record.project_id)args.project_id=proj.value||null;if(Object.keys(args).length===3){$('modal').close();return}}else Object.assign(args,{kind,title:title.value.trim()||(kind==='Capture'?String(data.body??'').trim().slice(0,100):''),data,area_id:area.value||null,project_id:proj.value||null,...(kind==='CollectionRecord'?{collection_id:c.id}:{})});void saveMutation(record?'update':'create',args,r=>{if(kind==='WorkspacePage')go('page:'+r.id);else if(kind==='Collection')go('collection:'+r.id);else if(kind==='Area')go('area:'+r.id);else void refresh()})}catch(e){$('form-error').textContent=e.message}};if(!$('modal').open)$('modal').showModal();if(kind==='Capture')root.querySelector('[aria-label=Текст]')?.focus();else title.focus()}catch(e){showError(e)}}
$('editor').addEventListener('submit',e=>{e.preventDefault();if(!saving&&!pending)editorSubmit?.()});$('close').addEventListener('click',()=>{if(!saving)$('modal').close()});$('modal').addEventListener('cancel',e=>{if(saving)e.preventDefault()});$('reload').addEventListener('click',()=>{notify('');void refresh()});$('capture').addEventListener('click',()=>{const [kind,,data]=quickAddContext();void edit(kind,null,{data})});$('menu').addEventListener('click',()=>{const open=$('sidebar').classList.toggle('open');$('menu').setAttribute('aria-expanded',String(open))});function closeNavigation(){
  $('sidebar').classList.remove('open');
  $('menu').setAttribute('aria-expanded','false');
}
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!$('sidebar').classList.contains('open')||$('modal').open||$('directory').open)return;
  closeNavigation();
  $('menu').focus();
});
const macKeyboard=/Mac/i.test(navigator.userAgentData?.platform??navigator.platform);
$('open-directory').querySelector('kbd').textContent=macKeyboard?'⌘ K':'Ctrl K';
$('open-directory').addEventListener('click',openDirectory);
$('directory-close').addEventListener('click',()=>$('directory').close());
$('directory-input').addEventListener('input',renderDirectory);
$('directory').addEventListener('keydown',directoryKeys);
document.addEventListener('keydown',event=>{
  if(!(event.metaKey||event.ctrlKey)||event.key.toLowerCase()!=='k'||$('modal').open)return;
  event.preventDefault();
  openDirectory();
});
window.addEventListener('hashchange',()=>{
  closeNavigation();
  window.scrollTo(0,0);
  $('content').focus({preventScroll:true});
  void refresh();
});
void refresh();
