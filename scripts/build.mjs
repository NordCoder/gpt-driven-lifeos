import './generate-lifeos-assets.mjs'
import {build} from 'esbuild'
import {mkdir,readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {copyMtprotoWasm,wasmPlugin} from './build-mtproto.mjs'
const out='dist/server'
await mkdir(out,{recursive:true})
const pdfEnabled=process.env.TELEGRAM_ENABLE_PDF==='1'
if(pdfEnabled){
 const pkg=JSON.parse(await readFile('package.json','utf8')),lock=JSON.parse(await readFile('package-lock.json','utf8'))
 if(pkg.dependencies?.unpdf!=='2.2.3'||lock.packages?.['node_modules/unpdf']?.version!=='2.2.3'||!lock.packages?.['node_modules/unpdf']?.integrity)throw Error('PDF adapter requires exact unpdf@2.2.3 and a generated lockfile')
}
const pdfPlugin={name:'pdf-provider',setup(b){if(pdfEnabled)b.onResolve({filter:/(^|\/)pdf-provider\.mjs$/},()=>({path:fileURLToPath(new URL('../attachments/pdf-provider-unpdf.mjs',import.meta.url))}))}}
// Keep the Site entry point under control of its original pipeline.
await build({entryPoints:{index:'worker/entry.js'},
  outdir:out,bundle:true,platform:'browser',format:'esm',target:'es2022',plugins:[pdfPlugin,wasmPlugin],...(pdfEnabled&&{conditions:['workerd','module']}),external:['node:*','./probe.wasm'],
  legalComments:'eof',minifySyntax:true})
await copyMtprotoWasm(out)
