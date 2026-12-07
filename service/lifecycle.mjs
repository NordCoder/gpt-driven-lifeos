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
export async function runSession({gate,create,execute,requestSignal,budgetMs}) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel,budgetMs)
  requestSignal?.addEventListener('abort',cancel,{once:true})
  if (requestSignal?.aborted) cancel()
  const {signal} = controller
  let lease,client,result,closed=true,interrupted=false
  try {
    lease = await bounded(() => gate.acquire(),signal,'UNSAFE_SESSION_STATE')
    if (signal.aborted) throw failure('CONNECTION_TIMEOUT')
    client = create()
    await bounded(() => client.open(signal),signal,'CONNECTION_TIMEOUT')
    result = await bounded(() => execute(client,signal),signal,'RPC_TIMEOUT')
  } catch (error) {
    result = {status:'error',terminal_error:mapError(error)}
  } finally {
    interrupted = signal.aborted
    cancel()
    clearTimeout(timer)
    requestSignal?.removeEventListener('abort',cancel)
    if (client) {
      try { closed = await bounded(() => client.close(),AbortSignal.timeout(2500),'UNSAFE_SESSION_STATE') === true }
      catch { closed=false }
    }
    const hold = !closed || (interrupted && client) || quarantine.has(result?.terminal_error?.code)
    if (lease && !hold) {
      try { await bounded(() => lease.release(),AbortSignal.timeout(1500),'UNSAFE_SESSION_STATE') }
      catch { result = {...result,status:'error',terminal_error:{code:'UNSAFE_SESSION_STATE'}} }
    }
    if (lease && hold) {
      result = {...result,status:'error',terminal_error:result?.terminal_error ?? {code:'UNSAFE_SESSION_STATE'},session_quarantined:true}
    }
  }
  return {...result,connection_closed:closed}
}
