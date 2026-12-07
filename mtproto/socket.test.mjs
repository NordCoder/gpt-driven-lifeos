import test from 'node:test'
import assert from 'node:assert/strict'
import {singleSocket} from './socket.mjs'

const testEndpoint = 'wss://venus.web.telegram.org/apiws_test'
class Socket extends EventTarget {
  readyState = 1
  close() {
    this.readyState = 3
    this.dispatchEvent(Object.assign(new Event('close'),{code:1000,wasClean:true}))
  }
}

test('DC, environment, protocol and lifetime dial count are enforced at the native constructor',async () => {
  const faults = []
  const guard = singleSocket(2,true,e => faults.push(e.code),Socket)
  assert.throws(() => new guard.Socket(testEndpoint.replace('_test',''),'binary'))
  assert.throws(() => new guard.Socket(testEndpoint,'text'))
  const socket = new guard.Socket(testEndpoint,'binary')
  assert.throws(() => new guard.Socket(testEndpoint,'binary'))
  assert.equal(await guard.seal(),true)
  assert.equal(socket.readyState,3)
  assert.throws(() => new guard.Socket(testEndpoint,'binary'))
  assert.deepEqual(faults,Array(4).fill('UNSAFE_SESSION_STATE'))
})

test('abnormal native closure is preserved after teardown',async () => {
  const guard = singleSocket(2,true,()=>{},Socket)
  const socket = new guard.Socket(testEndpoint,'binary')
  socket.dispatchEvent(Object.assign(new Event('close'),{code:1006,wasClean:false}))
  assert.equal(await guard.seal(),false)
})

test('teardown preceding a delayed dial closes the dial boundary',async () => {
  const guard = singleSocket(2,true,()=>{},Socket)
  assert.equal(await guard.seal(),true)
  assert.throws(() => new guard.Socket(testEndpoint,'binary'))
})
