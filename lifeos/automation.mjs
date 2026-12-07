// A durable receipt for external ChatGPT runs, NOT a scheduler or permission grant.
export const WORKFLOWS=['daily_start','daily_close','weekly_review','monthly_review','capture_triage','study_monitor','mail_monitor','calendar_refresh'];
export const RUN_STATES=['running','succeeded','partial','blocked','failed'];
export const AUTOMATION_SCHEMA={workflow:{type:'select',options:WORKFLOWS,required:true},slot:{type:'text',max:20,required:true},scope:{type:'text',max:80,required:true},status:{type:'select',options:RUN_STATES,required:true},summary:{type:'text',max:4000},finished_at:{type:'datetime'},result_ids:{type:'relations',target:null}};
export const AUTOMATION_FILTERS={workflow:['AutomationRun'],slot:['AutomationRun'],scope:['AutomationRun'],routine_date:['Task']};
function date(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v}
function slot(v){return typeof v==='string'&&(date(v)||(/^\d{4}-\d{2}-\d{2}T\d{2}:00Z$/.test(v)&&date(v.slice(0,10))&&Number(v.slice(11,13))<24))}
export function validAutomationFilter(k,v){switch(k){case 'workflow':return WORKFLOWS.includes(v);case 'slot':return slot(v);case 'scope':return typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(v);case 'routine_date':return date(v);default:return false}}
export function automationIdentity(kind,data){if(kind==='AutomationRun')return [kind,data.workflow,data.slot,data.scope];if(kind==='Task'&&data.routine_date)return ['RoutineOccurrence',data.routine_id,data.routine_date];return null}
export function validateAutomation(kind,data,fail){if(kind==='AutomationRun'){
 for(const k of ['workflow','slot','scope'])if(!validAutomationFilter(k,data[k]))throw fail('INVALID_ARGUMENT',k);
 const hourly=['capture_triage','study_monitor','mail_monitor','calendar_refresh'].includes(data.workflow);
 if(hourly?!data.slot.includes('T'):data.slot.includes('T'))throw fail('INVALID_ARGUMENT','slot');
 if(data.workflow==='weekly_review'&&new Date(data.slot+'T00:00:00Z').getUTCDay()!==1)throw fail('INVALID_ARGUMENT','slot');
 if(data.workflow==='monthly_review'&&!data.slot.endsWith('-01'))throw fail('INVALID_ARGUMENT','slot');
 if(data.status==='running'){if(data.finished_at!=null)throw fail('INVALID_STATE','finished_at')}else if(!data.finished_at||!data.summary?.trim())throw fail('INVALID_ARGUMENT','summary');
 }else if(kind==='Task'&&data.routine_date&&!data.routine_id)throw fail('INVALID_ARGUMENT','routine_id');}
export function checkAutomationEvolution(kind,oldData,newData,fail){if(kind==='AutomationRun'){
 for(const k of ['workflow','slot','scope'])if(oldData[k]!==newData[k])throw fail('IDENTITY_CONFLICT',k);
 if(oldData.status!=='running')throw fail('INVALID_STATE','status');
 }else if(kind==='Task'&&(oldData.routine_date!=null||newData.routine_date!=null)){
 for(const k of ['routine_id','routine_date'])if((oldData[k]??null)!==(newData[k]??null))throw fail('IDENTITY_CONFLICT',k);
 }}
export const automationContract={workflows:WORKFLOWS,states:RUN_STATES,filters:AUTOMATION_FILTERS,identity:'One AutomationRun per workflow, slot, scope, including archived. Planning slots: local YYYY-MM-DD (weekly Monday, monthly first). Monitoring slots: UTC YYYY-MM-DDTHH:00Z. Scope is an owner-defined stable ASCII slug. Create running; only fresh non-replayed success grants this invocation a claim. A receipt is not authorization. Running/uncertain runs never auto-resume. Close with succeeded/partial/blocked/failed plus factual summary; server sets finished_at. Terminal results immutable; recovery is explicitly authorized manual reconciliation, not a second run for the same slot.',routine:'Task with routine_id and routine_date has deterministic identity per routine/date, including archived. Both fields immutable after create; never silently revive archived occurrences. Only GPT interprets approved cadence; no server scheduler.'};
