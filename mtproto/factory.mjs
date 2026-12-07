import {MemoryStorage, WebSocketTransport} from '@mtcute/web'
import {BaseTelegramClient} from 'sites:base-client'
import {readStringSession} from '@mtcute/core/utils.js'
import {createRequestCrypto} from 'sites:request-crypto'
import wasm from 'sites:mtcute-wasm'
import {failure, mapError} from '../service/errors.mjs'
import {singleSocket} from './socket.mjs'
import {assertReadRpc} from './rpc-guard.mjs'
import {fileTransfer} from './file-transfer.mjs'

const platform = {
  getDeviceModel: () => 'Personal Telegram MCP',
  getDefaultLogLevel: () => -1,
  beforeExit: () => () => {},
  log() {},
}

function credentials(env) {
  const apiId = Number(env.TELEGRAM_API_ID)
  if (!Number.isInteger(apiId) || apiId < 1 || apiId > 2147483647 ||
      !/^[0-9a-f]{32}$/i.test(env.TELEGRAM_API_HASH ?? '')) throw failure('NOT_CONFIGURED')
  return {apiId, apiHash:env.TELEGRAM_API_HASH}
}

function checkedSession(env) {
  if (typeof env.TELEGRAM_SESSION !== 'string' || !env.TELEGRAM_SESSION) throw failure('NOT_CONFIGURED')
  try {
    if (env.TELEGRAM_SESSION.length > 4096) throw Error()
    const session = readStringSession(env.TELEGRAM_SESSION)
    if (!session.self || !Number.isSafeInteger(session.self.userId) || session.self.userId < 1 || session.self.isBot || session.authKey.length !== 256 ||
        session.primaryDcs.main.id !== session.primaryDcs.media.id) throw Error()
    return session
  } catch { throw failure('AUTH_REQUIRED') }
}

async function untilAborted(signal, work) {
  signal.throwIfAborted()
  let abort
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, {once:true})
  })
  try { return await Promise.race([work(), cancelled]) }
  finally { signal.removeEventListener('abort', abort) }
}

function createHandle(env, probe, fileDc=null, fileTest=false) {
  const credentialsForApp = credentials(env)
  const session = probe || fileDc!==null ? null : checkedSession(env)
  const dcId = fileDc ?? session?.primaryDcs.main.id ?? 2
  const testMode = probe || (fileDc!==null?fileTest:Boolean(session.primaryDcs.main.testMode))
  const stop = new AbortController()
  const abort = err => stop.abort(err)
  const guard = singleSocket(dcId, testMode, abort)
  // WebSocketTransport uses the DC id (fixed Telegram hostname), not this IP.
  const dcOption=fileDc===null?null:{id:fileDc,ipAddress:['','149.154.175.50','149.154.167.50','149.154.175.100','149.154.167.91','149.154.171.5'][fileDc],port:443,testMode}
  const client = new BaseTelegramClient({
    ...(dcOption&&{defaultDcs:{main:dcOption,media:{...dcOption,mediaOnly:true}}}),
    ...credentialsForApp, testMode, platform, disableUpdates:true, logLevel:-1,
    storage:new MemoryStorage(), crypto:createRequestCrypto(wasm),
    transport:new WebSocketTransport({ws:guard.Socket}),
    fallbackDcs:[], reconnectionStrategy:() => false,
    network:{
      middlewares:[], usePfs:false,
      connectionCount:kind => kind === 'main' ? 1 : 0,
    },
  })
  client.onError.add(err => abort(err))
  // Migration is implemented inside NetworkManager._call, outside its middleware stack.
  client.mt.network.changePrimaryDc = async () => { throw failure('UNSAFE_SESSION_STATE') }

  let start, ready = false, closing
  function active(parentSignal) {
    return parentSignal ? AbortSignal.any([parentSignal, stop.signal]) : stop.signal
  }
  return {
    selfId:session?.self.userId,dcId,testMode,
    async open(parentSignal) {
      if (start || closing) throw failure('UNSAFE_SESSION_STATE')
      const signal = active(parentSignal)
      signal.throwIfAborted()
      start = (async () => {
        signal.throwIfAborted()
        if (session) await client.importSession(session)
        signal.throwIfAborted()
        await client.connect()
        signal.throwIfAborted()
        ready = true
      })()
      await untilAborted(signal, () => start)
    },
    async callRaw(request, parentSignal) {
      if (!ready || closing) throw failure('UNSAFE_SESSION_STATE')
      const signal = active(parentSignal)
      return untilAborted(signal, () => client.call(request, {
        abortSignal:signal, timeout:8000, maxRetryCount:0, floodSleepThreshold:0,
      }))
    },
    close() {
      if (closing) return closing
      const receipt = guard.seal()
      abort(failure('UNSAFE_SESSION_STATE'))
      closing = (async () => {
        const deadline = AbortSignal.timeout(2000)
        try {
          return await untilAborted(deadline, async () => {
            await start?.catch(() => {})
            await client.destroy()
            return receipt
          })
        } catch { return false }
      })()
      return closing
    },
  }
}

function createClient(env,probe){
 const primary=createHandle(env,probe)
 const file=probe?null:fileTransfer({primary,primaryDc:primary.dcId,selfId:primary.selfId,createFileHandle:dc=>createHandle(env,false,dc,primary.testMode)})
 return {selfId:primary.selfId,open:s=>primary.open(s),rpc:(r,s)=>{assertReadRpc(r,probe);return primary.callRaw(r,s)},...(file&&{download:(r,w,o)=>file.transfer(r,w,o)}),close:()=>file?file.close():primary.close()}
}
export function sessionAccountId(env) { return checkedSession(env).self.userId }

export function createSessionClient(env) {
  return createClient(env, false)
}

export async function mtprotoProbe(env, requestSignal) {
  const deadline = AbortSignal.timeout(12000)
  const signal = requestSignal ? AbortSignal.any([requestSignal, deadline]) : deadline
  const started = Date.now()
  let handle, handshake = false, closed = true, terminalError
  try {
    handle = createClient(env, true)
    await handle.open(signal)
    const result = await handle.rpc({_: 'help.getConfig'}, signal)
    if (result?._ !== 'config' || result.testMode !== true || result.thisDc !== 2) {
      throw failure('UNSAFE_SESSION_STATE')
    }
    handshake = true
  } catch (error) {
    terminalError = signal.aborted ? {code:'CONNECTION_TIMEOUT'} : mapError(error)
  } finally {
    if (handle) closed = await handle.close()
  }
  if (!closed) terminalError = {code:'UNSAFE_SESSION_STATE'}
  return {
    status:terminalError ? 'error' : 'ok', network:'test', dc_id:2,
    handshake_confirmed:handshake, connection_closed:closed,
    elapsed_ms:Date.now()-started, ...(terminalError && {terminal_error:terminalError}),
  }
}
