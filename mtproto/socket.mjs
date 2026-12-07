import {failure} from '../service/errors.mjs'

const hosts = [null, 'pluto', 'venus', 'aurora', 'vesta', 'flora']

// A constructor is the final outbound boundary, including dials initiated inside mtcute.
export function singleSocket(dcId, testMode, onFault, NativeSocket = globalThis.WebSocket) {
  if (!Number.isInteger(dcId) || !hosts[dcId]) throw failure('UNSAFE_SESSION_STATE')
  const endpoint = `wss://${hosts[dcId]}.web.telegram.org/apiws${testMode ? '_test' : ''}`
  let attempted = false, sealed = false, socket, finish
  const receipt = new Promise(resolve => { finish = resolve })
  function Socket(url, protocol) {
    if (sealed || attempted || url !== endpoint || protocol !== 'binary') {
      onFault(failure('UNSAFE_SESSION_STATE'))
      throw failure('UNSAFE_SESSION_STATE')
    }
    attempted = true
    try {
      socket = new NativeSocket(url, protocol)
    } catch {
      finish(false)
      throw failure('CONNECTION_TIMEOUT')
    }
    socket.addEventListener('close', event => {
      finish(event.wasClean === true && [1000, 1001, 1005].includes(event.code))
      if (!sealed) onFault(failure('UNSAFE_SESSION_STATE'))
    }, {once: true})
    socket.addEventListener('error', () => {
      if (!sealed) onFault(failure('CONNECTION_TIMEOUT'))
    }, {once: true})
    return socket
  }
  return {
    Socket,
    seal() {
      sealed = true
      if (!attempted) finish(true)
      if (socket && socket.readyState < 2) {
        try { socket.close(1000) } catch { finish(false) }
      }
      return receipt
    },
  }
}
