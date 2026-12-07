import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {Miniflare} from 'miniflare'
import {readFile} from 'node:fs/promises'
import {wasmPlugin} from '../scripts/build-mtproto.mjs'

// A network double at the native socket boundary. All other code, including
// the request-specific Wasm instance and mtcute's handshake writer, is real.
const harness = `
import {mtprotoProbe} from './mtproto/factory.mjs'
export default {async fetch(request) {
  const frames = [], endpoints = []
  const stop = new AbortController()
  const fail = new URL(request.url).pathname === '/error'
  globalThis.WebSocket = class extends EventTarget {
    readyState = 0
    constructor(url,protocol) {
      super()
      endpoints.push([url,protocol])
      setTimeout(() => {
        if (fail) { this.dispatchEvent(new Event('error')); return }
        this.readyState = 1
        this.dispatchEvent(new Event('open'))
      },1)
    }
    send(bytes) {
      frames.push(bytes.byteLength)
      if(frames.length === 2) setTimeout(()=>stop.abort(),1)
    }
    close() {
      if (this.readyState >= 2) return
      this.readyState = 3
      this.dispatchEvent(new CloseEvent('close',{code:1000,wasClean:true}))
    }
  }
  const result = await mtprotoProbe({TELEGRAM_API_ID:'1', TELEGRAM_API_HASH:'0'.repeat(32)},stop.signal)
  return Response.json({frames,endpoints,result})
}}
`

test('workerd runs precompiled crypto and handshake writer; abort/error tears down one Test DC socket',async () => {
  const compiled = await build({stdin:{contents:harness,resolveDir:process.cwd()},bundle:true,
    write:false,platform:'browser',format:'esm',target:'es2022',plugins:[wasmPlugin]})
  const script = compiled.outputFiles[0].text
  assert.doesNotMatch(script,/new WebAssembly\.Module\(|WebAssembly\.(compile|instantiateStreaming)\(/)
  const mf = new Miniflare({modules:[
    {type:'ESModule',path:'worker.js',contents:script},
    {type:'CompiledWasm',path:'mtcute.wasm',contents:await readFile(new URL(import.meta.resolve('@mtcute/wasm/mtcute.wasm')))},
  ],compatibilityDate:'2026-07-01'})
  try {
    for(const path of ['/abort','/error']){
      const response = await mf.dispatchFetch('https://localhost'+path)
      const data = await response.json()
      assert.deepEqual(data.endpoints,[['wss://venus.web.telegram.org/apiws_test','binary']],JSON.stringify(data))
      assert.equal(data.result.connection_closed,true,JSON.stringify(data))
      assert.equal(data.result.handshake_confirmed,false)
      if(path === '/abort') {
        assert.equal(data.frames[0],64)
        assert.ok(data.frames[1] > 0)
      } else assert.equal(data.frames.length,0)
    }
  } finally {await mf.dispose()}
})
