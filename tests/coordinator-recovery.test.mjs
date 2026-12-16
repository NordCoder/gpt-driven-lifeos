import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {coordinator, recoverCoordinator} from '../service/coordinator.mjs'

test('owner recovery supports enabled reading and requires explicit confirmation, policy revision and matching generation', async () => {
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
    const recovery = {...env, TELEGRAM_SESSION:'existing'}
    const input = {confirm_no_active_requests:true, policy_revision:4}
    await assert.rejects(recoverCoordinator({...env, TELEGRAM_MODE:'experimental'},input), {code:'NOT_CONFIGURED'})
    await assert.rejects(recoverCoordinator(recovery,{...input, confirm_no_active_requests:false}), {code:'INVALID_ARGUMENT'})
    db.exec(`UPDATE telegram_access_state SET revision=5`)
    await assert.rejects(recoverCoordinator(recovery,input), {code:'BUSY'})
    const review = {...input, policy_revision:5}
    await assert.rejects(recoverCoordinator({...recovery, TELEGRAM_GENERATION:'2'},review), {code:'BUSY'})
    assert.deepEqual(await recoverCoordinator(recovery,review), {status:'ok',generation:2})
    assert.equal(db.prepare('SELECT document FROM telegram_access_state').get().document, '{"enabled":true}')
    await assert.rejects(recoverCoordinator(recovery,review), {code:'BUSY'})
    const current = await coordinator({...env, TELEGRAM_GENERATION:'2'}).acquire()
    await assert.rejects(previous.release(), {code:'UNSAFE_SESSION_STATE'})
    await assert.rejects(coordinator(env).acquire(), {code:'BUSY'})
    await current.release()
  } finally {db.close()}
})
