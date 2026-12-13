// Test-only local transport. Injects synthetic identity ONLY in this isolated fixture.
import {createServer} from 'node:http';
import {fixture} from '../lifeos/test-fixture.mjs';
import {withLifeOSUI} from '../lifeos/ui/http.mjs';
import {createAttachmentFaults} from './attachment-browser-faults.mjs';
const attachmentFaults=process.argv.includes('--attachments')?createAttachmentFaults():null;
const f=fixture();f.env.LIFEOS_UI_ENABLED='1';const worker=withLifeOSUI(f.worker);
if(process.argv.includes("--attachments")){
 const {Miniflare}=await import("miniflare");
 const storage=new Miniflare({modules:true,script:"export default {fetch(){return new Response(null,{status:404})}}",r2Buckets:["FILES"]});
 f.env.LIFEOS_ATTACHMENTS=await storage.getR2Bucket("FILES");
 process.once("SIGTERM",async()=>{await storage.dispose();process.exit(0)});
}
const c=await f.create('Collection','Synthetic courses',{fields:[{key:'points',type:'number',label:'Баллы'},{key:'max',type:'number',label:'Максимум'},{key:'state',type:'status',label:'Статус',options:['active','done']}]});
await f.create('CollectionRecord','Synthetic A',{points:75,max:100,state:'active'},{collection_id:c.id});
await f.create('CollectionRecord','<img src=x onerror=alert(1)>',{points:90,max:100,state:'done'},{collection_id:c.id});
await f.create('Task','Synthetic task',{due_date:'2026-12-05'});
await f.create('WorkspacePage','Synthetic dashboard',{layout:[{key:'table',type:'table',title:'Предметы',source:{kind:'CollectionRecord',collection_id:c.id},columns:[{field:'title'},{field:'data.points',label:'Баллы'},{field:'calc.ratio',label:'Процент',format:'progress'}],formulas:[{key:'ratio',label:'Процент',op:'percent',left:'data.points',right:'data.max'}],sort:{field:'data.points',direction:'desc'}},{key:'chart',type:'chart',title:'Баллы по статусу',source:{kind:'CollectionRecord',collection_id:c.id},group_by:'data.state',aggregation:'sum',value_field:'data.points',chart_type:'bar'},{key:'note',type:'text',title:'Текст',text:'<script>window.__xss=1</script>'},{key:'metric',type:'cards',title:'Task count',span:1,source:{kind:'Task'}},{key:'list',type:'list',title:'Task list',source:{kind:'Task'}},{key:'board',type:'board',title:'Task board',source:{kind:'Task'},group_by:'data.status'},{key:'calendar',type:'calendar',title:'Task dates',source:{kind:'Task'},date_field:'data.due_date'}]});
if(process.argv.includes('--active-ui')){
 const {calendarBounds}=await import('../lifeos/ui/config.mjs');
 const {SUBJECT_FIELDS}=await import('../lifeos/ui/presets.mjs');
 const d=calendarBounds(), scheduled=new Date(d.today+'T12:00:00').toISOString();
 const study=await f.create('Area','Study');
 const subjects=await f.create('Collection','Предметы',{fields:SUBJECT_FIELDS},{area_id:study.id});
 const subject=await f.create('CollectionRecord','Synthetic subject',{points:42,maximum:60,state:'В процессе',deadline:d.today},{collection_id:subjects.id});
 const goal=await f.create('Goal','Synthetic goal',{}, {area_id:study.id});
 const project=await f.create('Project','Synthetic project',{goal_id:goal.id,favorite:true}, {area_id:study.id});
 const section=await f.create('Section','Synthetic section',{scope_type:'global',position:0});
 await f.create('Task','Synthetic root task',{status:'todo',section_id:section.id,scheduled_at:scheduled,labels:'synthetic, study'});
 await f.create('Task','Synthetic study task',{status:'todo',subject_id:subject.id,due_date:d.today},{area_id:study.id,project_id:project.id});
 await f.create('JournalEntry','Synthetic study note',{date:d.today,body:'Synthetic study note body',subject_id:subject.id},{area_id:study.id});
 await f.create('Event','Synthetic calendar event',{start:scheduled});
 await f.create('Capture','Synthetic capture',{body:'Synthetic inbox text'});
}
if(process.argv.includes('--integrations')){
 const t=await f.create('Task','Synthetic integration task');const time='2026-12-06T09:00:00Z';
 await f.create('ContextDocument','Synthetic context',{drive_file_id:'Synthetic_Drive123',role:'profile',url:'https://drive.google.com/file/d/Synthetic_Drive123/view'});
 await f.create('ExternalReference','Synthetic Telegram source',{provider:'telegram',role:'evidence',external_key:'["group:1","2"]',target_id:t.id,observed_at:time});
 await f.create('IntegrationState','Synthetic Telegram state',{provider:'telegram',stream:'study',status:'partial',checked_at:time});
 const plan=await f.create('DailyPlan','Integration fixture plan',{date:'2026-01-01',status:'approved',task_ids:[t.id]});const op=await f.create('IntegrationOperation','Synthetic publication',{provider:'todoist',intent_key:'synthetic-publish',action:'create',target_id:t.id,plan_id:plan.id});await f.update(op,{data:{status:'unknown',observed_at:time}});
}
if(process.argv.includes('--automations')){
 const running=await f.create('AutomationRun','Synthetic running',{workflow:'daily_start',slot:'2026-12-06',scope:'global'});
 const partial=await f.create('AutomationRun','Synthetic partial',{workflow:'study_monitor',slot:'2026-12-06T09:00Z',scope:'study'});await f.update(partial,{data:{status:'partial',summary:'Synthetic incomplete coverage'}});
 const succeeded=await f.create('AutomationRun','Synthetic success',{workflow:'weekly_review',slot:'2026-12-07',scope:'global'});await f.update(succeeded,{data:{status:'succeeded',summary:'Synthetic completed'}});
}
const server=createServer(async(req,res)=>{try{const url=`http://127.0.0.1:${server.address().port}${req.url}`;const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(', '):v);headers.set('oai-authenticated-user-id','synthetic-owner');const chunks=[];for await(const chunk of req)chunks.push(chunk);const bytes=Buffer.concat(chunks);const request=new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)&&{body:bytes})});const control=attachmentFaults?.control(request,bytes);let result=control||await worker.fetch(request,f.env);if(attachmentFaults&&!control)result=await attachmentFaults.observe(request,bytes,result);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()))}catch(e){res.writeHead(500);res.end('fixture error')}});server.listen(0,'127.0.0.1',()=>console.log(`http://127.0.0.1:${server.address().port}`));
