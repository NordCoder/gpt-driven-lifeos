import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {withLifeOS} from './http.mjs'
const base='https://local.invalid',prefix='/api/lifeos/v1/'
export function fixture({migration=true,legacyTitles=false,legacyNoteLimits=false}={}){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const file of ['0001_coordinator.sql','0002_access_policy.sql',...(migration?['0003_lifeos_core.sql','0004_lifeos_tree_changes.sql','0005_lifeos_subject_filter.sql']:[])])sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 if(migration&&!legacyTitles)sqlite.exec('BEGIN;\n'+readFileSync(new URL('../migrations/0006_lifeos_task_titles.sql',import.meta.url),'utf8')+'\nCOMMIT;');
 if(migration&&!legacyTitles){
  sqlite.exec(readFileSync(new URL('../migrations/0007_lifeos_attachments.sql',import.meta.url),'utf8'));
  if(!legacyNoteLimits)sqlite.exec('BEGIN;\n'+readFileSync(new URL('../migrations/0008_lifeos_note_capacity.sql',import.meta.url),'utf8')+'\nCOMMIT;');
  sqlite.exec(readFileSync(new URL('../migrations/0010_lifeos_folder_locks.sql',import.meta.url),'utf8'));
  if(!legacyNoteLimits)sqlite.exec(readFileSync(new URL('../migrations/0009_lifeos_reminders.sql',import.meta.url),'utf8'));
 }
 if(migration&&!legacyTitles&&!legacyNoteLimits)sqlite.exec(readFileSync(new URL('../migrations/0011_lifeos_note_bodies.sql',import.meta.url),'utf8'));
 const fault={};function statement(sql,args=[]){return {sql,args,bind(...a){return statement(sql,a)},async first(){if(fault.read)throw Error('private db diagnostic');return sqlite.prepare(sql).get(...args)??null},async all(){return {success:true,results:sqlite.prepare(sql).all(...args)}},async run(){if(fault.audit&&sql.startsWith('INSERT INTO lifeos_requests'))throw Error('private db diagnostic');if(fault.finish&&sql.startsWith('UPDATE lifeos_requests'))throw Error('private db diagnostic');const r=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}}}}}
 const db={prepare:sql=>statement(sql),async batch(statements){if(fault.beforeBatch)await fault.beforeBatch();sqlite.exec('BEGIN');try{const results=statements.map((s,i)=>{if(fault.batchIndex===i)throw Error('private batch failure');const r=sqlite.prepare(s.sql).run(...s.args);return {success:true,meta:{changes:Number(r.changes)}}});sqlite.exec('COMMIT');if(fault.afterCommit)throw Error('lost response');return results}catch(e){if(sqlite.isTransaction)sqlite.exec('ROLLBACK');throw e}}};
 const env={TELEGRAM_COORDINATOR:db,TELEGRAM_OWNER_ID:'synthetic-owner',TELEGRAM_SITES_INGRESS:'accepted-private-dispatch-risk',LIFEOS_ENABLED:'1',LIFEOS_MCP_ENABLED:'1'};const legacy={async fetch(req){return new Response('legacy:'+new URL(req.url).pathname,{status:202})}};const worker=withLifeOS(legacy);let seq=0;
 function req(op,args={},overrides={}){return new Request(base+prefix+op,{method:'POST',headers:{'oai-authenticated-user-id':'synthetic-owner','origin':base,'x-lifeos-client':'1','content-type':'application/json','sec-fetch-site':'same-origin',...overrides.headers},body:JSON.stringify(args),...Object.fromEntries(Object.entries(overrides).filter(([k])=>k!=='headers'))})}
 async function call(op,args={},overrides={}){const response=await worker.fetch(req(op,args,overrides),env);return {http:response.status,headers:response.headers,...await response.json()}}
 const mutation=()=>`test_key_${++seq}`;async function create(kind,title,data={},more={}){const a=await call('create',{mutation_key:mutation(),kind,title,data,...more});assert.equal(a.status,'ok',JSON.stringify(a));return a.record}
 async function update(r,changes){const a=await call('update',{id:r.id,expected_revision:r.revision,mutation_key:mutation(),...changes});assert.equal(a.status,'ok',JSON.stringify(a));return a.record}
 return {sqlite,env,worker,fault,call,create,update,req,mutation}
}
export const count=(f,t)=>f.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n
export const audit=(f,r)=>f.sqlite.prepare('SELECT * FROM lifeos_requests WHERE id=?').get(r.request_id)
export function expectError(r,code){assert.equal(r.status,'error',JSON.stringify(r));assert.equal(r.error.code,code,JSON.stringify(r))}
