import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {coordinator} from '../service/coordinator.mjs'
import {runSession} from '../service/lifecycle.mjs'
import {mapError} from '../service/errors.mjs'
import {tl} from '@mtcute/core'
function setup() {
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0001_coordinator.sql',import.meta.url),'utf8'))
  let lose=false
  const binding={prepare(sql){return {bind(...args){return {async run(){
    await new Promise(resolve=>setImmediate(resolve))
    const {changes}=db.prepare(sql).run(...args)
    if(lose) {lose=false; throw new Error('lost response')}
    return {success:true,meta:{changes}}
  }}}}}}
  const env={TELEGRAM_MODE:'coordinated',TELEGRAM_COORDINATOR:binding,TELEGRAM_GENERATION:'1'}
  return {gate:()=>coordinator(env),db,lose:()=>{lose=true}}
}
test('independent coordinators compete for one owner, stale release cannot clear next lease',async()=>{
  const {gate}=setup()
  const races=await Promise.allSettled(Array.from({length:16},()=>gate().acquire()))
  const winners=races.filter(r=>r.status==='fulfilled')
  assert.equal(winners.length,1)
  assert.ok(races.filter(r=>r.status==='rejected').every(r=>r.reason.code==='BUSY'))
  const first=winners[0].value
  await first.release()
  const second=await gate().acquire()
  await assert.rejects(first.release(),{code:'UNSAFE_SESSION_STATE'})
  await assert.rejects(gate().acquire(),{code:'BUSY'})
  await second.release()
})
test('lost acquire result compensates its own unused claim; abandoned active lease fails closed',async()=>{
  const {gate,lose}=setup()
  lose()
  await assert.rejects(gate().acquire(),{code:'UNSAFE_SESSION_STATE'})
  const active=await gate().acquire()
  await assert.rejects(gate().acquire(),{code:'BUSY'})
  await active.release()
})
test('lost release result cannot unlock subsequent owner',async()=>{
  const {gate,lose}=setup()
  const lease=await gate().acquire()
  lose()
  await assert.rejects(lease.release(),{code:'UNSAFE_SESSION_STATE'})
  const next=await gate().acquire()
  await assert.rejects(lease.release(),{code:'UNSAFE_SESSION_STATE'})
  await next.release()
})
test('manual generation rotation fences stale deployment',async()=>{
  const {gate,db}=setup()
  const old=await gate().acquire()
  db.exec('UPDATE telegram_gate SET generation=2, owner=NULL')
  await assert.rejects(old.release(),{code:'UNSAFE_SESSION_STATE'})
  await assert.rejects(gate().acquire(),{code:'BUSY'})
})
test('experimental requires explicit test-account setting, diagnostic never acquires',()=>{
  for (const env of [{},{TELEGRAM_MODE:'diagnostic'},{TELEGRAM_MODE:'experimental'},{TELEGRAM_MODE:'coordinated'}])
    assert.throws(()=>coordinator(env),{code:'NOT_CONFIGURED'})
})
test('actual Telegram RPC errors expose stable codes and flood wait',()=>{
  const err=text=>tl.RpcError.fromTl({errorCode:420,errorMessage:text})
  assert.deepEqual(mapError(err('FLOOD_WAIT_61')),{code:'FLOOD_WAIT',retry_after_seconds:61})
  assert.deepEqual(mapError(err('AUTH_KEY_DUPLICATED')),{code:'AUTH_KEY_DUPLICATED'})
  assert.deepEqual(mapError(new Error('secret canary')),{code:'INTERNAL_ERROR'})
})
for(const scenario of ['normal','exception','duplicate','uncertain close','timeout','cancel']) {
  test('lifecycle '+scenario,async()=>{
    const {gate}=setup()
    const ac=new AbortController()
    const events=[]
    const result=await runSession({gate:gate(),budgetMs:scenario==='timeout'?30:3000,requestSignal:ac.signal,
      create:()=>({async open(){events.push('open')},async close(){events.push('close');return scenario!=='uncertain close'}}),
      async execute(){events.push('execute')
        if(scenario==='exception') throw new Error('canary')
        if(scenario==='duplicate') throw Object.assign(new Error(),{text:'AUTH_KEY_DUPLICATED'})
        if(scenario==='cancel') ac.abort()
        if(['timeout','cancel'].includes(scenario)) return new Promise(()=>{})
        return {status:'ok'}
      }})
    assert.deepEqual(events,['open','execute','close'])
    assert.equal(result.connection_closed,scenario!=='uncertain close')
    if(['duplicate','uncertain close'].includes(scenario)) {
      assert.equal(result.session_quarantined,true)
      await assert.rejects(gate().acquire(),{code:'BUSY'})
    } else await (await gate().acquire()).release()
  })
}
