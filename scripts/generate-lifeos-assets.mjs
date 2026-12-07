import {readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
const root=new URL('../lifeos/ui/',import.meta.url), assets={};
for(const name of ['index.html','style.css','app.mjs','config.mjs','presets.mjs','workspace.html','react-app.css'])assets[name]=await readFile(new URL(name,root),'utf8');
assets['react-app.css']+='\n'+await readFile(new URL('task-editor.css',root),'utf8')+'\n'+await readFile(new URL('study-accordion.css',root),'utf8')+'\n'+await readFile(new URL('week-view.css',root),'utf8');
for (const name of ['nunito-sans-latin-wght-normal.woff2','nunito-sans-cyrillic-wght-normal.woff2']) {
  assets[name]=(await readFile(new URL('fonts/'+name,root))).toString('base64');
}
const workspace=await build({
  entryPoints:[new URL('workspace.jsx',root).pathname],
  bundle:true,format:'esm',platform:'browser',target:'es2020',
  external:['/lifeos/assets/app.mjs'],minify:true,define:{'process.env.NODE_ENV':'"production"'},write:false
});
assets['workspace.mjs']=workspace.outputFiles[0].text;
const reactApp=await build({
  entryPoints:[new URL('react-app.jsx',root).pathname],
  bundle:true,format:'esm',platform:'browser',target:'es2020',
  minify:true,define:{'process.env.NODE_ENV':'"production"'},write:false
});
assets['react-app.mjs']=reactApp.outputFiles[0].text;
const result='// Generated from UI source. Do not edit; run node scripts/generate-lifeos-assets.mjs.\nexport const assets=Object.freeze('+JSON.stringify(assets,null,1)+');\n';
const target=new URL('assets.generated.mjs',root);
if(process.argv.includes('--check')){if(await readFile(target,'utf8')!==result)throw Error('LifeOS generated assets are stale')}else await writeFile(target,result);
