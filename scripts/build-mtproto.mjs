import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {copyFile, mkdir, readFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const wasmPath = fileURLToPath(import.meta.resolve('@mtcute/wasm/mtcute.wasm'))
const wasmName = 'mtcute.wasm'

// The build stops for a dependency change so network behavior gets audited again.
async function pinnedSource(path, expected) {
  const contents = await readFile(path, 'utf8')
  if (createHash('sha256').update(contents).digest('hex') !== expected) {
    throw Error('Review Worker compatibility rules for ' + path)
  }
  return contents
}

const workerCompatibility = {
  name:'mtcute-worker-compatibility',
  setup(builder) {
    builder.onLoad({filter:/[/\\]@mtcute[/\\]wasm[/\\]index\.js$/}, async ({path}) => {
      const source = await pinnedSource(path,'10d450faacca3a71c2f29de3828965ebd84b60b0bf9622e5781c2f7a5300c4d1')
      const start = source.indexOf('  if (!(module instanceof WebAssembly.Instance))')
      const end = source.indexOf('  wasm = module.exports;',start)
      const content = 'const SIMD_AVAILABLE = false;\n'+source.slice(source.indexOf('function getWasmUrl'),start)+
        '  if (!(module instanceof WebAssembly.Instance)) throw Error("Pre-instantiated WASM required");\n'+source.slice(end)
      return {contents:content,loader:'js'}
    })
    builder.onLoad({filter:/[/\\]long[/\\]index\.js$/}, async ({path}) => {
      const source = await pinnedSource(path,'8d6b1d2162ff21170db73d6b91e313e6b90bd35acfdd60453b2792ec433ae69e')
      const start = source.indexOf('try {',source.indexOf('var wasm = null;'))
      const end = source.indexOf('/**',start)
      return {contents:source.slice(0,start)+source.slice(end),loader:'js'}
    })
    builder.onLoad({filter:/[/\\]@mtcute[/\\]core[/\\]network[/\\]session-connection\.js$/}, async ({path}) => {
      const source = await pinnedSource(path,'3588cbe4b6d43e9feb31042d7754ba42da17668383ca863b8d90cd8c65e48b99')
      const start = source.indexOf('        case "AUTH_KEY_PERM_EMPTY":')
      const end = source.indexOf('        case "MSG_WAIT_TIMEOUT":',start)
      // Surface permanent-key errors and CONNECTION_NOT_INITED without automatic
      // PFS key generation, additional help.getNearestDc, or an application retry.
      return {contents:source.slice(0,start)+source.slice(end),loader:'js',resolveDir:dirname(path)}
    })
    builder.onLoad({filter:/[/\\]@mtcute[/\\]web[/\\]wasm\.js$/}, () => ({
      contents:'export async function loadWasmBinary(module) { if (!(module instanceof WebAssembly.Module)) throw Error("Compiled WASM required"); return WebAssembly.instantiate(module) }',
      loader:'js',
    }))
  },
}

export const wasmPlugin = {
  name:'mtcute-request-crypto',
  setup(builder) {
    workerCompatibility.setup(builder)
    builder.onResolve({filter:/^sites:base-client$/}, () => ({
      path:join(dirname(fileURLToPath(import.meta.resolve('@mtcute/core'))),'highlevel','base.js'),
    }))
    builder.onResolve({filter:/^sites:mtcute-wasm$/}, () => ({path:'./'+wasmName,external:true}))
    builder.onResolve({filter:/^sites:request-crypto$/}, () => ({path:'provider',namespace:'request-local'}))
    builder.onLoad({filter:/.*/,namespace:'request-local'}, async () => {
      // Upstream @mtcute/wasm keeps its instance and mutable scratch buffers at
      // module scope. Instantiate that scope inside each request-specific factory.
      const bundle = await build({
        stdin:{contents:'export {WebCryptoProvider} from "@mtcute/web"',resolveDir:root},
        write:false, bundle:true, format:'iife', globalName:'provider',
        platform:'browser', target:'es2022', plugins:[workerCompatibility],
        minify:true, legalComments:'inline',
      })
      return {
        contents:'export function createRequestCrypto(module){\n'+bundle.outputFiles[0].text+
          '\nreturn new provider.WebCryptoProvider({wasmInput:module})\n}',
        loader:'js',
      }
    })
  },
}

export async function copyMtprotoWasm(outputDir) {
  await mkdir(outputDir,{recursive:true})
  await copyFile(wasmPath,join(outputDir,wasmName))
}
