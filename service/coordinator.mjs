import {failure} from './errors.mjs'
const local = new Map()
const claim = 'UPDATE telegram_gate SET owner=? WHERE slot=1 AND generation=? AND owner IS NULL'
const release = 'UPDATE telegram_gate SET owner=NULL WHERE slot=1 AND generation=? AND owner=?'

async function changed(db, sql, args) {
  try {
    const result = await db.prepare(sql).bind(...args).run()
    if (result.success && [0,1].includes(result.meta?.changes)) return result.meta.changes
  } catch {}
  throw failure('UNSAFE_SESSION_STATE')
}

export function coordinator(env) {
  if (env.TELEGRAM_MODE === 'coordinated') {
    const generation = Number(env.TELEGRAM_GENERATION)
    if (!env.TELEGRAM_COORDINATOR?.prepare || !Number.isSafeInteger(generation) || generation < 1)
      throw failure('NOT_CONFIGURED')
    return { async acquire() {
      const owner = crypto.randomUUID()
      if (!await changed(env.TELEGRAM_COORDINATOR,claim,[owner,generation])) throw failure('BUSY')
      return {async release() {
        if (!await changed(env.TELEGRAM_COORDINATOR,release,[generation,owner])) throw failure('UNSAFE_SESSION_STATE')
      }}
    }}
  }
  if (env.TELEGRAM_MODE === 'experimental' && env.TELEGRAM_TEST_ACCOUNT === 'isolated-test-account') {
    return {async acquire() {
      if (local.has('experimental')) throw failure('BUSY')
      const owner = crypto.randomUUID()
      local.set('experimental',owner)
      return {async release() {
        if (local.get('experimental') !== owner) throw failure('UNSAFE_SESSION_STATE')
        local.delete('experimental')
      }}
    }}
  }
  throw failure('NOT_CONFIGURED')
}
