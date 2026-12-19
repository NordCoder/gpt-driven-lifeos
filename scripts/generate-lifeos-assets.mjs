import {readFile,writeFile} from 'node:fs/promises';
import {buildLifeOSUI} from './lifeos-ui-build.mjs';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const root=new URL('../lifeos/ui/',import.meta.url), assets={};
for (const name of ['index.html', 'config.mjs', 'presets.mjs', 'manifest.webmanifest', 'reminder-worker.js', 'icon.svg']) {
  assets[name] = await readFile(new URL(name, root), 'utf8');
}
for (const name of ['nunito-sans-latin-wght-normal.woff2','nunito-sans-cyrillic-wght-normal.woff2']) {
  assets[name]=(await readFile(new URL('fonts/'+name,root))).toString('base64');
}
const reactApp = await buildLifeOSUI();
assets['react-app.css'] = reactApp.css;
assets['react-app.mjs'] = reactApp.js;
const parser = await build({
  entryPoints: [fileURLToPath(new URL('features/notes/markdown-worker.mjs',root))],
  bundle: true, format: 'iife', platform: 'browser', target: 'es2022',
  minify: true, write: false, legalComments: 'none',
});
if (parser.outputFiles.length !== 1) throw Error('Expected single Markdown worker bundle');
assets['markdown-worker.js'] = parser.outputFiles[0].text;
// Separate isolated renderer. Never execute the Mermaid bundle in LifeOS itself.
const diagram=await build({entryPoints:[fileURLToPath(new URL('features/notes/diagram-frame.mjs',root))],bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true,write:false,legalComments:'none',define:{'process.env.NODE_ENV':'"production"'}});
if(diagram.outputFiles.length!==1)throw Error('Expected single isolated diagram bundle');
assets['diagram-frame.js']=diagram.outputFiles[0].text;
const result='// Generated from UI source. Do not edit; run node scripts/generate-lifeos-assets.mjs.\nexport const assets=Object.freeze('+JSON.stringify(assets,null,1)+');\n';
const target=new URL('assets.generated.mjs',root);
if(process.argv.includes('--check')){if(await readFile(target,'utf8')!==result)throw Error('LifeOS generated assets are stale')}else await writeFile(target,result);
