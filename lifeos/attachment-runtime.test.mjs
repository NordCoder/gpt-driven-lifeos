import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

// A private, synthetic workerd harness. No route is added to the Site.
test('local R2 binding verifies conditional PUT, lost receipt, download and deletion', async (t) => {
  const bytes = 'synthetic local file';
  const metadata = {
    state: 'pending',
    name: 'note.svg',
    id: 'los_' + '3'.repeat(32),
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import {uploadAttachment,downloadAttachment,deleteAttachment} from './lifeos/application/attachment-storage.mjs';
 const row=${JSON.stringify(metadata)};
 export default {
 async fetch(request,{FILES}){
 try{
 if(request.method==='PUT'){
 const result=await uploadAttachment(FILES,row,request.body);
 return Response.json(result);
 }
 if(request.method==='DELETE'){
 await deleteAttachment(FILES,{...row,state:'deleting'});
 return new Response(null,{status:204});
 }
 return await downloadAttachment(FILES,{...row,state:'ready'});
 }catch(error){ return new Response(error.lifeosCode||error.name,{status:400}); }
 }
 };`,
    },
    bundle: true,
    format: 'esm',
    write: false,
    target: 'es2022',
  });
  const mf = new Miniflare({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-04-01',
    r2Buckets: ['FILES'],
  });
  t.after(() => mf.dispose());
  const dispatch = (method, body) =>
    mf.dispatchFetch('https://local.invalid/file', { method, body });
  const bucket = await mf.getR2Bucket('FILES');
  const key = 'lifeos/attachments/v1/' + metadata.id;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await dispatch('PUT', bytes);
    const text = await result.text();
    assert.equal(result.status, 200, text);
    assert.equal(JSON.parse(text).sha256, metadata.sha256);
  }
  const download = await dispatch('GET');
  assert.equal(download.headers.get('Content-Type'), 'application/octet-stream');
  assert.equal(await download.text(), bytes);
  await bucket.put(key, 'x'.repeat(bytes.length));
  assert.equal((await dispatch('PUT', bytes)).status, 400);
  assert.equal(await (await bucket.get(key)).text(), 'x'.repeat(bytes.length));
  assert.equal((await dispatch('GET')).status, 400);
  assert.equal((await dispatch('DELETE')).status, 204);
  assert.equal(await bucket.get(key), null);
});
