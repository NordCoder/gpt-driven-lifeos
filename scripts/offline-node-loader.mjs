// Test only: reuse the exact Long and RpcError implementations in the supplied, pinned vendor bundle.
// This is not a general replacement for npm packages or the Worker runtime.
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const vendor=process.env.TGMCP_TEST_VENDOR?pathToFileURL(process.env.TGMCP_TEST_VENDOR).href:null
export async function resolve(specifier,context,next){
 if(vendor&&specifier==='long')return {url:'data:text/javascript,'+encodeURIComponent(`export {Long as default} from ${JSON.stringify(vendor)}`),shortCircuit:true}
 if(vendor&&specifier==='@mtcute/core')return {url:'data:text/javascript,'+encodeURIComponent(`import {RpcError} from ${JSON.stringify(vendor)};export const tl={RpcError}`),shortCircuit:true}
 return next(specifier,context)
}
export async function load(url,context,next){
 if(url.endsWith('.wasm')){const b=await readFile(new URL(url));return {format:'module',source:`export default new WebAssembly.Module(Buffer.from('${b.toString('base64')}','base64'))`,shortCircuit:true}}
 return next(url,context)
}
