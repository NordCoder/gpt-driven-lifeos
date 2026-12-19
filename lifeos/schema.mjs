// No dynamic SQL or executable formulas. Stable field keys, not display names.
import {validateLayout, COMPONENTS, FORMULAS} from './ui/config.mjs'
import {INTEGRATION_SCHEMAS,validateIntegration,integrationContract} from './integrations.mjs'
import {workspaceContract} from './workspace-contract.mjs'
import {AUTOMATION_SCHEMA,validateAutomation,automationContract} from './automation.mjs'
import {validFolder,validTags} from './domain/journal.mjs'
import {isMonthly, planTypes} from './domain/finance.mjs'
import {validHabit} from './domain/habit.mjs'
import {validateRecurrence} from './domain/recurrence.mjs'
import {APPEARANCE_ICONS,APPEARANCE_COLORS} from './domain/appearance.mjs'
export const CORE_VERSION='0.6.0'
import {MAX_NOTE_BODY_BYTES, NOTE_CHUNK_BYTES, NOTE_JSON_BYTES, MAX_NOTE_DATA_BYTES, MAX_NOTE_BODY_CHARACTERS} from './domain/note-limits.mjs'
export {MAX_NOTE_DATA_BYTES, MAX_NOTE_BODY_CHARACTERS}
export const MAX_DATA_BYTES=16384
export const MAX_PAGE_BYTES=114688
// Allow long task titles while leaving room for two full snapshots in history.
import {MAX_TASK_TITLE_JSON_BYTES} from './domain/task-title-limits.mjs'
export {MAX_TASK_TITLE_JSON_BYTES}
export const fail=(code,field)=>Object.assign(new Error(code),{lifeosCode:code,...(field&&{field})})
export const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype
const own=(x,k)=>Object.hasOwn(x,k)
export const object=(x,field='arguments')=>{if(!isObject(x))throw fail('INVALID_ARGUMENT',field);return x}
export function only(x,allowed,field='arguments'){object(x,field);if(Object.keys(x).some(k=>!allowed.includes(k)))throw fail('INVALID_ARGUMENT',field);return x}
export const bytes=x=>new TextEncoder().encode(x).length
export function string(x,field,max=300,min=1){if(typeof x!=='string'||x.length>max||x.trim().length<min||x.includes('\u0000'))throw fail('INVALID_ARGUMENT',field);return x}
export function recordTitle(kind,x){if(kind!=='Task')return string(x,'title');const title=string(x,'title',Infinity);if(bytes(JSON.stringify(title))>MAX_TASK_TITLE_JSON_BYTES)throw fail('LIMIT_EXCEEDED','title');return title}
export function integer(x,field,min=1,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(x)||x<min||x>max)throw fail('INVALID_ARGUMENT',field);return x}
export function id(x,field='id'){if(typeof x!=='string'||!/^los_[0-9a-f]{32}$/.test(x))throw fail('INVALID_ARGUMENT',field);return x}
export function key(x,field='mutation_key'){if(typeof x!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(x))throw fail('INVALID_ARGUMENT',field);return x}
const text=(max=2000,required=false)=>({type:'text',max,required})
const date=(required=false)=>({type:'date',required})
const select=(options,required=false)=>({type:'select',options,required})
const number=(required=false)=>({type:'number',required})
const ref=(target)=>({type:'relation',target})
const refs=target=>({type:'relations',target})
const common={description:text(8000),notes:text(8000)}
const lifecycle=select(['active','paused','completed','cancelled'])
const appearance={icon:select(APPEARANCE_ICONS),color:select(APPEARANCE_COLORS)}
const taskStatus=select(['inbox','todo','doing','done','cancelled'])
const money={amount_minor:{type:'integer',min:1,required:true},currency:{type:'currency',required:true},date:date(true),category:text(100),notes:text(4000)}
export const SYSTEM_SCHEMAS=Object.freeze({
 Area:{...common,...appearance,status:lifecycle,favorite:{type:'checkbox'},area_view:select(['tasks','study','finance']),subject_collection_id:ref('Collection'),workspace_page_id:ref('WorkspacePage')},
 Goal:{...common,status:lifecycle,favorite:{type:'checkbox'},target_date:date(),progress:{type:'number',min:0,max:100}},
 Project:{...common,...appearance,status:lifecycle,favorite:{type:'checkbox'},goal_id:ref('Goal'),target_date:date(),progress:{type:'number',min:0,max:100}},
 Task:{...common,status:{type:'text',max:80},priority:select(['low','normal','high','urgent']),due_date:date(),scheduled_at:{type:'datetime'},scheduled_has_time:{type:'checkbox'},completed_at:{type:'datetime'},estimate_minutes:{type:'integer',min:0,max:10080},repeat:text(120),recurrence:{type:'recurrence'},section:text(100),section_id:ref('Section'),position:{type:'integer',min:0,max:1000000},routine_id:ref('Routine'),routine_date:date(),parent_id:ref('Task'),subject_id:ref('CollectionRecord'),labels:text(1000)},
 Section:{...common,scope_type:select(['global','project','area','subject'],true),scope_id:text(100),position:{type:'integer',min:0,max:1000000}},
 Routine:{...common,status:lifecycle,habit:{type:'habit'},cadence:text(1000),next_date:date()},
 DailyPlan:{date:date(true),status:select(['draft','approved','closed']),task_ids:refs('Task'),notes:text(8000)},
 WeeklyPlan:{week_start:date(true),status:select(['draft','approved','closed']),task_ids:refs('Task'),goal_ids:refs('Goal'),notes:text(8000)},
 JournalEntry:{favorite:{type:'checkbox'},date:date(true),body:{...text(MAX_NOTE_BODY_CHARACTERS),min:0,max_bytes:MAX_NOTE_BODY_BYTES,description:'Exact Markdown. Required on create, may be empty. Stored separately. Use note_read for omitted bodies and staged edits for replacement.'},folder:text(240),tags:text(500),task_id:ref('Task'),subject_id:ref('CollectionRecord')},
 NoteFolder:{favorite:{type:'checkbox'},folder:text(240,true),task_id:ref('Task'),subject_id:ref('CollectionRecord')},
 Expense:money,Income:money,
 FinancePlan:{plan_type:select(planTypes,true),...money,recurrence:{type:'recurrence'},date:{...date(),description:'Start date for recurring plans (required, monthly by default). Optional due date for debts.'},closed:{type:'checkbox'}},
 Metric:{date:date(true),value:number(true),unit:text(80),notes:text(4000)},
 Review:{period_start:date(true),period_end:date(true),period:select(['daily','weekly','monthly','custom']),body:text(12000,true)},
 Decision:{date:date(true),body:text(12000,true),status:select(['proposed','accepted','superseded','rejected'])},
 Capture:{body:text(12000,true),status:select(['new','processed','needs_clarification']),source:text(100),source_ref:text(1000)},
 Event:{start:{type:'datetime',required:true},end:{type:'datetime'},notes:text(4000),source_ref:text(1000)},
 Collection:{description:text(8000),fields:{type:'fields',required:true}},
 CollectionRecord:{},
 WorkspacePage:{description:text(8000),favorite:{type:'checkbox'},show_on_home:{type:'checkbox'},layout:{type:'layout',required:true}},
 ...INTEGRATION_SCHEMAS,
 AutomationRun:AUTOMATION_SCHEMA
})
export const KINDS=Object.keys(SYSTEM_SCHEMAS)
export const CUSTOM_TYPES=['text','number','date','datetime','checkbox','select','status','multi_select','url','relation','rating']
const fieldKey=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,47}$/.test(x)&&!['constructor','prototype','__proto__','title','id','revision'].includes(x)
function validDate(x){if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;const d=new Date(x+'T00:00:00.000Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x}
function validDatetime(x){if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(x)||!validDate(x.slice(0,10)))return false;return Number.isFinite(Date.parse(x))&&Number(x.slice(11,13))<24&&Number(x.slice(14,16))<60&&Number(x.slice(17,19))<60}
export function validateFields(fields){if(!Array.isArray(fields)||fields.length>40)throw fail('INVALID_ARGUMENT','fields');const keys=new Set();for(const f of fields){only(f,['key','label','type','options','target'],'field');if(!fieldKey(f.key)||keys.has(f.key)||!CUSTOM_TYPES.includes(f.type))throw fail('INVALID_ARGUMENT','fields');keys.add(f.key);string(f.label,'label',100);if(['select','status','multi_select'].includes(f.type)){if(!Array.isArray(f.options)||!f.options.length||f.options.length>60||new Set(f.options).size!==f.options.length)throw fail('INVALID_ARGUMENT','options');for(const opt of f.options)string(opt,'option',100)}else if(own(f,'options'))throw fail('INVALID_ARGUMENT','options');if(f.type==='relation'){if(!KINDS.includes(f.target))throw fail('INVALID_ARGUMENT','target')}else if(own(f,'target'))throw fail('INVALID_ARGUMENT','target')}}
// Existing keys/types and choices remain valid. No destructive schema edits in MVP.
export function checkSchemaEvolution(oldFields,newFields){const map=new Map(newFields.map(f=>[f.key,f]));for(const old of oldFields){const n=map.get(old.key);if(!n||n.type!==old.type||n.target!==old.target||(old.options||[]).some(o=>!n.options?.includes(o)))throw fail('SCHEMA_CONFLICT','fields')}}
function validateValue(v,s,k,references){if(v===null){if(s.required)throw fail('INVALID_ARGUMENT',k);return}switch(s.type){
 case 'text':string(v,k,s.max??4000,s.min??(s.required?1:0));break
 case 'number':if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e12||v<(s.min??-Infinity)||v>(s.max??Infinity))throw fail('INVALID_ARGUMENT',k);break
 case 'integer':integer(v,k,s.min??0,s.max??Number.MAX_SAFE_INTEGER);break
 case 'rating':integer(v,k,1,10);break
 case 'currency':if(typeof v!=='string'||!/^[A-Z]{3}$/.test(v))throw fail('INVALID_ARGUMENT',k);break
 case 'date':if(!validDate(v))throw fail('INVALID_ARGUMENT',k);break
 case 'datetime':if(!validDatetime(v))throw fail('INVALID_ARGUMENT',k);break
 case 'checkbox':if(typeof v!=='boolean')throw fail('INVALID_ARGUMENT',k);break
 case 'select':case 'status':if(!s.options.includes(v))throw fail('INVALID_ARGUMENT',k);break
 case 'multi_select':if(!Array.isArray(v)||v.length>60||new Set(v).size!==v.length||v.some(x=>!s.options.includes(x)))throw fail('INVALID_ARGUMENT',k);break
 case 'url':{string(v,k,2000);try{const u=new URL(v);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error()}catch{throw fail('INVALID_ARGUMENT',k)}break}
 case 'relation':references.push({id:id(v,k),kind:s.target,field:k});break
 case 'relations':if(!Array.isArray(v)||v.length>50||new Set(v).size!==v.length)throw fail('INVALID_ARGUMENT',k);for(const r of v)references.push({id:id(r,k),kind:s.target,field:k});break
 case 'habit':if(!validHabit(v,validDate))throw fail('INVALID_ARGUMENT',k);break
 case 'recurrence':if(!validateRecurrence(v))throw fail('INVALID_ARGUMENT',k);break
 case 'fields':validateFields(v);break
 case 'layout':references.push(...validateLayout(v,KINDS));break
 default:throw fail('INVALID_ARGUMENT',k)
}}
export function validateData(kind,data,fields=[]){object(data,'data');if(!KINDS.includes(kind))throw fail('INVALID_ARGUMENT','kind');const schema=kind==='CollectionRecord'?Object.fromEntries(fields.map(f=>[f.key,f])):SYSTEM_SCHEMAS[kind];const refs=[];for(const [k,v] of Object.entries(data)){if(!own(schema,k))throw fail('INVALID_ARGUMENT','data.'+k.slice(0,48));if(kind==='JournalEntry'&&k==='body'){
 if(typeof v!=='string'||!v.isWellFormed())throw fail('INVALID_ARGUMENT','body');
 if(bytes(v)>MAX_NOTE_BODY_BYTES)throw Object.assign(fail('NOTE_TOO_LARGE','body'),{size:bytes(v)});
}else validateValue(v,schema[k],k,refs)}for(const [k,s] of Object.entries(schema))if(s.required&&(!own(data,k)||data[k]===null))throw fail('INVALID_ARGUMENT',k);if(kind==='JournalEntry'){if(data.folder!=null&&!validFolder(data.folder))throw fail('INVALID_ARGUMENT','folder');if(data.tags!=null&&!validTags(data.tags))throw fail('INVALID_ARGUMENT','tags')}if(kind==='NoteFolder'&&!validFolder(data.folder))throw fail('INVALID_ARGUMENT','folder');if(kind==='FinancePlan'){
  if(isMonthly(data.plan_type)&&!data.date)throw fail('INVALID_ARGUMENT','date');
  if(data.recurrence&&(!isMonthly(data.plan_type)||data.recurrence.basis!=='scheduled'||data.recurrence.anchor!==data.date))throw fail('INVALID_ARGUMENT','recurrence');
}if(kind==='Review'&&data.period_end<data.period_start)throw fail('INVALID_ARGUMENT','period_end');if(kind==='Event'&&data.end&&Date.parse(data.end)<=Date.parse(data.start))throw fail('INVALID_ARGUMENT','end');if(kind==='Task'&&data.recurrence){if(data.repeat||!data.scheduled_at||data.routine_id||data.routine_date)throw fail('INVALID_ARGUMENT','recurrence')}validateIntegration(kind,data,fail);validateAutomation(kind,data,fail);if((kind==='ExternalReference'&&data.role==='projection')||kind==='IntegrationOperation'){const target=refs.find(r=>r.field==='target_id');if(target&&data.provider==='todoist')target.kind='Task';if(target&&data.provider==='calendar')target.kind='Event'}const encoded=JSON.stringify(kind==='JournalEntry'?{...data,body:undefined}:data);if(bytes(encoded)>(kind==='JournalEntry'?MAX_NOTE_DATA_BYTES:MAX_DATA_BYTES))throw fail('LIMIT_EXCEEDED','data');return {encoded,refs}}
export const schemaInfo=()=>({version:CORE_VERSION,workspace_contract:workspaceContract,integration_contract:integrationContract,automation_contract:automationContract,system:SYSTEM_SCHEMAS,custom_types:CUSTOM_TYPES,view_config:{components:COMPONENTS,formulas:FORMULAS,max_blocks:12,example:[{key:'tasks',type:'table',title:'Tasks',span:2,source:{kind:'Task'},columns:[{field:'title',label:'Task'},{field:'data.status',format:'badge'}],sort:{field:'data.due_date',direction:'asc'},filters:[{field:'data.status',op:'neq',value:'done'}]}],field_paths:'title, created_at, updated_at, data.<field_key>, calc.<formula_key>',filter_ops:['eq','neq','contains','gte','lte','empty','not_empty','today','this_week','this_month','before_today','week_start'],chart_types:['bar','line'],aggregation:['count','sum','avg'],formula_shape:{key:'ratio',label:'Progress',op:'percent',left:'data.points',right:100},source_fields:['kind','area_id','project_id','collection_id','query','plan_scope'],plan_scope:'Task source only: daily or weekly. Resolves exact local day or Monday plan; read by plan_id.',column_formats:['plain','percent','progress','badge','money']},workspace_presets:['today','week','projects','study','finance','journal','reviews','inbox','integrations','automations'],limits:{data_bytes:MAX_DATA_BYTES,note_data_bytes:MAX_NOTE_DATA_BYTES,note_body_bytes:MAX_NOTE_BODY_BYTES,note_chunk_bytes:NOTE_CHUNK_BYTES,mcp_request_bytes:NOTE_JSON_BYTES,task_title_json_bytes:MAX_TASK_TITLE_JSON_BYTES,other_title_characters:300,collection_fields:40,query_limit:50}})
// Stable canonical serialization of JSON input for mutation receipts.
export function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(isObject(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x)}
