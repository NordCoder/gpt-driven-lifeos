import {readFile,writeFile} from 'node:fs/promises';
import {buildLifeOSUI} from './lifeos-ui-build.mjs';
const root=new URL('../lifeos/ui/',import.meta.url), assets={};
for (const name of ['index.html', 'config.mjs', 'presets.mjs']) {
  assets[name] = await readFile(new URL(name, root), 'utf8');
}
for (const name of ['nunito-sans-latin-wght-normal.woff2','nunito-sans-cyrillic-wght-normal.woff2']) {
  assets[name]=(await readFile(new URL('fonts/'+name,root))).toString('base64');
}
const reactApp = await buildLifeOSUI();
assets['react-app.css'] = reactApp.css;
assets['react-app.mjs'] = reactApp.js;
const result='// Generated from UI source. Do not edit; run node scripts/generate-lifeos-assets.mjs.\nexport const assets=Object.freeze('+JSON.stringify(assets,null,1)+');\n';
const target=new URL('assets.generated.mjs',root);
if(process.argv.includes('--check')){if(await readFile(target,'utf8')!==result)throw Error('LifeOS generated assets are stale')}else await writeFile(target,result);
