import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {buildDomBundle} from './test-ui-bundle.mjs';

test('Journal previews portable GFM without active content or remote embeds',t=>{
 const dom=new JSDOM('<main/>',{runScripts:'outside-only',url:'https://lifeos.test/'});
 t.after(()=>dom.window.close());
 const {window}=dom;
 const bundle=buildDomBundle({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {flushSync} from 'react-dom';
 import {JournalBody} from './lifeos/ui/features/record-editor/JournalBody.jsx';
 const root=createRoot(document.querySelector('main'));
 window.show=value=>flushSync(()=>root.render(<JournalBody name="body" definition={{type:'text',max:12000}} value={value} onChange={()=>{}}/>));
 window.toggle=()=>flushSync(()=>document.querySelector('button').click());
 `}});
 window.eval(bundle);
 const source=['# Title','','| A | B |','|---|---|','| **bold** | ~~old~~ |','','[ok](https://example.org) [bad](javascript:alert(1)) [data](data:text/html,test) [relative](//example.org)','', '![img](https://example.org/img.png)','<svg onload=alert(1)></svg><img src=x onerror=alert(1)>','', '    <script>alert(1)</script>'].join('\n');
 window.show(source);
 window.toggle();
 const article=window.document.querySelector('article');
 assert.equal(article.querySelector('table strong').textContent,'bold');
 assert.equal(article.querySelector('del').textContent,'old');
 assert.equal(article.querySelectorAll('a[href]').length,1);
 assert.equal(article.querySelector('a[href]').hostname,'example.org');
 assert.equal(article.querySelectorAll('svg,img,script,[onload],[onerror]').length,0);
 assert.match(article.querySelector('pre').textContent,/<script>/);
 window.toggle();
 assert.equal(window.document.querySelector('textarea').value,source);
});
