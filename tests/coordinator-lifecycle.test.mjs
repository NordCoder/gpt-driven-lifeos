import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {coordinator} from '../service/coordinator.mjs'
import {runSession} from '../service/lifecycle.mjs'

const deferred = () => {let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
function setup(t, fault=async(_sql,apply)=>apply()) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(readFileSync(new URL('../migrations/0001_coordinator.sql',import.meta.url),'utf8'))
  const binding={prepare(sql){return {bind(...args){return {run:()=>fault(sql,()=>({success:true,meta:{changes:db.prepare(sql).run(...args).changes}}))}}}}}
  const env={TELEGRAM_MODE:'coordinated',TELEGRAM_GENERATION:'1',TELEGRAM_COORDINATOR:binding}
  return {gate:()=>coordinator(env),owner:()=>db.prepare('SELECT owner,generation FROM telegram_gate').get()}
}
const never=()=>new Promise(()=>{})
const clean=async()=>true
for (const stage of ['open','execute']) {
  test('cancel during '+stage+' releases only after confirmed close',async t=>{
    const {gate,owner}=setup(t),ac=new AbortController(),entered=deferred(),closing=deferred(),closed=deferred()
    const work=runSession({gate:gate(),budgetMs:3000,requestSignal:ac.signal,
      create:()=>({open:stage==='open'?()=>{entered.resolve();return never()}:async()=>{},close:()=>{closing.resolve();return closed.promise}}),
      execute:()=>{entered.resolve();return never()}})
    await entered.promise;ac.abort();await closing.promise
    await assert.rejects(gate().acquire(),{code:'BUSY'})
    closed.resolve(true)
    const result=await work
    assert.equal(result.status,'error');assert.equal(result.connection_closed,true)
    assert.equal(result.session_quarantined,undefined)
    assert.equal(owner().owner,null);assert.equal(owner().generation,1)
    await (await gate().acquire()).release()
  })
}
test('budget expiration with a confirmed close is recoverable',async t=>{
  const {gate,owner}=setup(t)
  const result=await runSession({gate:gate(),budgetMs:20,create:()=>({open:async()=>{},close:clean}),execute:never})
  assert.equal(result.terminal_error.code,'RPC_TIMEOUT');assert.equal(result.connection_closed,true)
  assert.equal(owner().owner,null)
})
test('uncertain close and observed session faults remain quarantined',async t=>{
  for(const [close,code] of [[async()=>false,'RPC_TIMEOUT'],[clean,'AUTH_KEY_DUPLICATED'],[clean,'UNSAFE_SESSION_STATE']]){
    const {gate,owner}=setup(t),ac=new AbortController()
    const result=await runSession({gate:gate(),budgetMs:3000,requestSignal:ac.signal,create:()=>({open:async()=>{},close}),execute:async()=>{
      if(code==='RPC_TIMEOUT'){ac.abort();return never()}
      throw Object.assign(Error(),{code})
    }})
    assert.equal(result.session_quarantined,true);assert.notEqual(owner().owner,null)
    await assert.rejects(gate().acquire(),{code:'BUSY'})
  }
})
test('lost acquire receipt clears only its own unused claim, without creating a client',async t=>{
  let lose=true
  const {gate,owner}=setup(t,async(sql,apply)=>{const receipt=apply();if(lose&&sql.includes('SET owner=?')){lose=false;throw Error('lost receipt')}return receipt})
  const result=await runSession({gate:gate(),budgetMs:3000,create:()=>assert.fail('no MTProto client'),execute:()=>assert.fail()})
  assert.equal(result.terminal_error.code,'UNSAFE_SESSION_STATE');assert.equal(owner().owner,null);assert.equal(owner().generation,1)
  await (await gate().acquire()).release()
})
test('acquire completed after cancellation is released without dialing',async t=>{
  const started=deferred(),receipt=deferred(),ac=new AbortController(),retained=[]
  let pause=true
  const {gate,owner}=setup(t,async(sql,apply)=>{if(pause&&sql.includes('SET owner=?')){pause=false;const result=apply();started.resolve();await receipt.promise;return result}return apply()})
  const work=runSession({gate:gate(),budgetMs:3000,requestSignal:ac.signal,ctx:{waitUntil(p){retained.push(p)}},create:()=>assert.fail('no MTProto client'),execute:()=>assert.fail()})
  await started.promise;ac.abort();receipt.resolve();const result=await work
  await Promise.all(retained)
  assert.equal(result.status,'error');assert.equal(owner().owner,null)
  assert.ok(retained.length>0);await (await gate().acquire()).release()
})
test('release failure before commit is retried using the same owner; response remains an error',async t=>{
  let lose=true
  const {gate,owner}=setup(t,async(sql,apply)=>{if(lose&&sql.includes('SET owner=NULL')){lose=false;throw Error('lost release')}return apply()})
  const result=await runSession({gate:gate(),budgetMs:3000,create:()=>({open:async()=>{},close:clean}),execute:async()=>({status:'ok'})})
  assert.equal(result.terminal_error.code,'UNSAFE_SESSION_STATE');assert.equal(owner().owner,null)
  await (await gate().acquire()).release()
})
