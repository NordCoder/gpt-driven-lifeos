import {failure,mapError} from './errors.mjs'
const quarantine = new Set(['SESSION_REVOKED','SESSION_EXPIRED','AUTH_KEY_DUPLICATED','AUTH_REQUIRED','UNSAFE_SESSION_STATE'])
function bounded(start, signal, code) {
  return new Promise((resolve,reject) => {
    const abort = () => reject(failure(code))
    if (signal.aborted) return abort()
    signal.addEventListener('abort',abort,{once:true})
    Promise.resolve().then(() => {
      if (signal.aborted) throw failure(code)
      return start()
    }).then(resolve,reject).finally(() => signal.removeEventListener('abort',abort))
  })
}
// Keep teardown alive across an HTTP disconnect, within the Worker runtime's
// own limits. This is not a lease TTL or a guarantee against process death.
function retain(ctx, work) {
  ctx?.waitUntil?.(work.then(()=>{},()=>{}))
  return work
}
export function runSession(options) {
  return retain(options.ctx,session(options))
}
async function session({gate,create,execute,requestSignal,budgetMs,ctx}) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel,budgetMs)
  requestSignal?.addEventListener('abort',cancel,{once:true})
  if (requestSignal?.aborted) cancel()
  const {signal} = controller
  let acquisition,lease,client,result,closed=true,interrupted=false,observedFault
  const observe = async work => {
    try {
      const output = await work()
      if (quarantine.has(output?.terminal_error?.code)) observedFault = output.terminal_error
      return output
    } catch (error) {
      const fault = mapError(error)
      if (quarantine.has(fault.code)) observedFault = fault
      throw error
    }
  }
  try {
    lease = await bounded(() => (acquisition=gate.acquire()),signal,'UNSAFE_SESSION_STATE')
    if (signal.aborted) throw failure('CONNECTION_TIMEOUT')
    client = create()
    await bounded(() => observe(() => client.open(signal)),signal,'CONNECTION_TIMEOUT')
    result = await bounded(() => observe(() => execute(client,signal)),signal,'RPC_TIMEOUT')
  } catch (error) {
    result = {status:'error',terminal_error:mapError(error)}
  } finally {
    interrupted = signal.aborted
    cancel()
    clearTimeout(timer)
    requestSignal?.removeEventListener('abort',cancel)
    if (!lease && acquisition && interrupted) {
      // A late successful acquire never reaches create(). Reclaim its own
      // unused lease even if the request has already stopped waiting for it.
      const cleanup = retain(ctx,acquisition.then(l=>l.release(),()=>{}))
      try { await bounded(() => cleanup,AbortSignal.timeout(1500),'UNSAFE_SESSION_STATE') }
      catch {}
    }
    if (client) {
      try { closed = await bounded(() => client.close(),AbortSignal.timeout(2500),'UNSAFE_SESSION_STATE') === true }
      catch { closed=false }
    }
    // close() must seal every dial boundary and confirm all socket closures.
    // Cancellation alone is not uncertainty once that receipt is available.
    const hold = !closed || observedFault || quarantine.has(result?.terminal_error?.code)
    if (lease && !hold) {
      try { await bounded(() => retain(ctx,lease.release()),AbortSignal.timeout(1500),'UNSAFE_SESSION_STATE') }
      catch { result = {...result,status:'error',terminal_error:{code:'UNSAFE_SESSION_STATE'}} }
    }
    if (lease && hold) {
      result = {...result,status:'error',terminal_error:observedFault ?? result?.terminal_error ?? {code:'UNSAFE_SESSION_STATE'},session_quarantined:true}
    }
  }
  return {...result,connection_closed:closed}
}
