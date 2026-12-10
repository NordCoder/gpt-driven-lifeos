import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {coordinator, recoverCoordinator} from '../service/coordinator.mjs'

test('owner recovery requires paused policy, a revoked session and a matching generation', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(`CREATE TABLE telegram_gate (slot INTEGER, generation INTEGER, owner TEXT);
      CREATE TABLE telegram_access_state (singleton INTEGER, initialized INTEGER, revision INTEGER, document TEXT);
      INSERT INTO telegram_gate VALUES (1, 1, NULL);
      INSERT INTO telegram_access_state VALUES (1, 1, 4, '{"enabled":true}');`)
    const binding = {prepare(sql) {return {bind(...args) {return {async run() {
      return {success:true, meta:{changes:db.prepare(sql).run(...args).changes}}
    }}}}}}
    const env = {TELEGRAM_MODE:'coordinated', TELEGRAM_GENERATION:'1', TELEGRAM_COORDINATOR:binding}
    const previous = await coordinator(env).acquire()
    const recovery = {...env, TELEGRAM_MODE:'diagnostic'}
    const input = {confirm_session_revoked:true, policy_revision:4}
    await assert.rejects(recoverCoordinator(env,input), {code:'NOT_CONFIGURED'})
    await assert.rejects(recoverCoordinator({...recovery, TELEGRAM_SESSION:'existing'},input), {code:'NOT_CONFIGURED'})
    await assert.rejects(recoverCoordinator(recovery,{...input, confirm_session_revoked:false}), {code:'INVALID_ARGUMENT'})
    await assert.rejects(recoverCoordinator(recovery,input), {code:'BUSY'})
    db.exec(`UPDATE telegram_access_state SET revision=5, document='{"enabled":false}'`)
    await assert.rejects(recoverCoordinator(recovery,input), {code:'BUSY'})
    const review = {...input, policy_revision:5}
    assert.deepEqual(await recoverCoordinator(recovery,review), {status:'ok',generation:2})
    await assert.rejects(recoverCoordinator(recovery,review), {code:'BUSY'})
    const current = await coordinator({...env, TELEGRAM_GENERATION:'2'}).acquire()
    await assert.rejects(previous.release(), {code:'UNSAFE_SESSION_STATE'})
    await assert.rejects(coordinator(env).acquire(), {code:'BUSY'})
    await current.release()
  } finally {db.close()}
})
