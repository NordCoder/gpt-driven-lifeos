// Deterministic recovery build for the exact v1.1 deployment supplied by the owner.
// This is NOT a replacement for the canonical pinned npm/esbuild/workerd build.
// Only the third-party dependency region and license notice are reused byte-for-byte;
// every first-party module is read from the current source tree.
import {readFile,mkdir,copyFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const base=process.argv[2]&&path.resolve(process.argv[2])
if(!base)throw Error('Usage: node scripts/relink-offline.mjs /path/to/old/dist [output-dir]')
const out=path.resolve(process.argv[3]??path.join(root,'dist-offline'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const pins={'index.js':'564b659a77629fa7a695561e7266104d3ab1e2f60336d444f21e42b2f7d55b1e','mtcute.wasm':'1a3bd5cc18f43ea2b3bfafe2352ab61752a19ede25a5a32d12af00c06f2c37f2','probe.wasm':'ccf59f0f7a7625ee380ed228905aadfa11072ac14cea1c53d1e7f3953d4d48c6'}
for(const [file,expected] of Object.entries(pins))if(sha(await readFile(path.join(base,'server',file)))!==expected)throw Error('Unexpected base artifact: '+file)
const old=await readFile(path.join(base,'server/index.js'),'utf8')
const split=(marker,start=0)=>{const i=old.indexOf(marker,start);if(i<0)throw Error('Missing vendor marker: '+marker);return i}
const prelude=old.slice(0,split('// worker/build-info.js\n'))
const vendorStart=split('// node_modules/@fuman/utils/misc/index.js\n')
const vendorEnd=split('// mtproto/factory.mjs\nimport wasm3',vendorStart)
const vendor=old.slice(vendorStart,vendorEnd)
const license=old.slice(split('/*! Bundled license information:',vendorEnd))
const modules=new Map(),visiting=new Set(),outModules=[]
const externals={long:'{default:long_default}','@mtcute/web':'{MemoryStorage,WebSocketTransport}','sites:base-client':'{BaseTelegramClient}','@mtcute/core/utils.js':'{readStringSession}','sites:request-crypto':'{createRequestCrypto}','sites:mtcute-wasm':'{default:__tgWasm}'}
const local=(from,spec)=>path.posix.normalize(path.posix.join(path.posix.dirname(from),spec))
const lookup=(from,spec)=>spec.startsWith('.')?`__tgModules[${JSON.stringify(local(from,spec))}]`:`__tgExternal[${JSON.stringify(spec)}]`
async function compile(file){
 if(modules.has(file))return
 if(visiting.has(file))throw Error('Circular source module: '+file)
 visiting.add(file);let source=await readFile(path.join(root,file),'utf8')
 const deps=[],exports=[]
 source=source.replace(/^import\s+([^\n]+?)\s+from\s+['"]([^'"\n]+)['"];?\s*$/gm,(all,clause,spec)=>{
  if(spec.startsWith('.'))deps.push(local(file,spec));else if(!Object.hasOwn(externals,spec))throw Error('Unsupported external: '+spec)
  const target=lookup(file,spec)
  if(clause.trim().startsWith('{'))return `const ${clause} = ${target};`
  if(!/^[A-Za-z_$][\w$]*$/.test(clause.trim()))throw Error('Unsupported import: '+all)
  return `const ${clause} = ${target}.default;`
 })
 source=source.replace(/^export\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"\n]+)['"];?\s*$/gm,(all,names,spec)=>{
  if(!spec.startsWith('.'))throw Error('External re-export unsupported')
  deps.push(local(file,spec));for(const n of names.split(',').map(s=>s.trim()).filter(Boolean)){if(!/^[A-Za-z_$][\w$]*$/.test(n))throw Error('Unsupported re-export: '+n);exports.push(`${n}:${lookup(file,spec)}.${n}`)}return ''
 })
 source=source.replace(/^export\s+((?:async\s+)?function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm,(_,kind,name)=>{exports.push(name);return `${kind} ${name}`})
 source=source.replace(/^export\s+default\s+/gm,()=>{exports.push('default:__tgDefault');return 'const __tgDefault = '})
 if(/^(?:import\s+(?!\()|export\s+)/m.test(source))throw Error('Unhandled source import/export in '+file)
 for(const d of deps)await compile(d)
 visiting.delete(file);modules.set(file,true)
 outModules.push(`// First-party module: ${file}\n__tgModules[${JSON.stringify(file)}] = (() => {\n${source}\nreturn {${exports.join(',')}};\n})();\n`)
}
await compile('worker/entry.js')
const linked=`// v1.2.0 offline recovery build; vendor SHA-256 ${pins['index.js']}\nimport __tgWasm from './mtcute.wasm';\n${prelude}${vendor}\nconst __tgExternal = {${Object.entries(externals).map(([k,v])=>`${JSON.stringify(k)}:${v}`).join(',')}};\nconst __tgModules = Object.create(null);\n${outModules.join('\n')}\nexport default __tgModules['worker/entry.js'].default;\n${license}`
if(out===path.resolve(root)||out===base||out===path.parse(out).root)throw Error('Refusing to overwrite source/base/root')
await mkdir(path.join(out,'server'),{recursive:true});await mkdir(path.join(out,'.openai'),{recursive:true})
await writeFile(path.join(out,'server/index.js'),linked)
for(const file of ['mtcute.wasm','probe.wasm'])await copyFile(path.join(base,'server',file),path.join(out,'server',file))
await copyFile(path.join(root,'.openai/hosting.json'),path.join(out,'.openai/hosting.json'))
console.log(JSON.stringify({kind:'offline-recovery-candidate',modules:[...modules.keys()],index_sha256:sha(linked),vendor_region_sha256:sha(vendor),output:out},null,2))
