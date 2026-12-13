import { collectExpiredAttachments } from './application/attachments.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { fixture, expectError } from './test-fixture.mjs';

test('attachment operations are disabled without an explicit binding', async () => {
  const f = fixture();
  assert.equal((await f.call('schema')).attachments, undefined);
  expectError(await f.call('attachment_list', { id: 'los_' + 'a'.repeat(32) }), 'NOT_CONFIGURED');
});

test('owner web attachment lifecycle on local D1 and R2 preserves revision, replay and privacy', async (t) => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import {withLifeOS} from './lifeos/http.mjs';
 export default withLifeOS({fetch(){return new Response(null,{status:404})}});`,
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
    bindings: {
      LIFEOS_ENABLED: '1',
      TELEGRAM_OWNER_ID: 'synthetic-owner',
      TELEGRAM_SITES_INGRESS: 'accepted-private-dispatch-risk',
    },
    d1Databases: ['TELEGRAM_COORDINATOR'],
    r2Buckets: ['LIFEOS_ATTACHMENTS'],
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('TELEGRAM_COORDINATOR');
  for (const file of (await readdir('migrations')).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = (await readFile('migrations/' + file, 'utf8'))
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    await db.batch(
      sql
        .split(';')
        .filter((text) => text.trim())
        .map((text) => db.prepare(text)),
    );
  }
  const origin = 'https://local.invalid';
  const headers = {
    'oai-authenticated-user-id': 'synthetic-owner',
    origin: origin,
    'x-lifeos-client': '1',
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
  };
  const send = (op, body, extra = {}) =>
    mf.dispatchFetch(origin + '/api/lifeos/v1/' + op, {
      method: 'POST',
      headers: { ...headers, ...extra },
      body,
    });
  const call = async (op, args) => (await send(op, JSON.stringify(args))).json();
  assert.equal((await call('schema', {})).attachments, true);
  const content = '<script>untrusted</script>';
  let n = 0;
  let previousOwner;
  for (const kind of ['Task', 'Area', 'Project', 'JournalEntry']) {
    const { record } = await call('create', {
      kind,
      title: 'Fixture',
      data: kind === 'JournalEntry' ? { body: 'Markdown', date: '2026-01-02' } : {},
      mutation_key: 'create_file_' + ++n,
    });
    const id = record.id;
    const meta = {
      id,
      expected_revision: record.revision,
      name: 'тест.html',
      size: content.length,
      mime: 'text/html',
      sha256: createHash('sha256').update(content).digest('hex'),
      mutation_key: 'upload_fixture_' + n,
    };
    const upload = async (data = meta, extra = {}, body = content) =>
      (
        await send('attachment_upload', body, {
          'content-type': 'application/octet-stream',
          'x-lifeos-file': encodeURIComponent(JSON.stringify(data)),
          ...extra,
        })
      ).json();
    expectError(await upload(meta, { 'oai-authenticated-user-id': 'wrong' }), 'AUTH_REQUIRED');
    expectError(await upload(meta, { origin: 'https://remote.invalid' }), 'ACCESS_DENIED');
    expectError(await upload({ ...meta, expected_revision: 99 }), 'REVISION_CONFLICT');
    expectError(await upload({ ...meta, name: '../task' }), 'INVALID_ARGUMENT');
    expectError(await upload(meta, {}, 'short'), 'INVALID_ARGUMENT');
    assert.deepEqual((await call('attachment_list', { id })).items, []);
    const saved = await upload();
    assert.equal(saved.status, 'ok', JSON.stringify(saved));
    assert.equal((await upload()).replayed, true);
    expectError(await upload({ ...meta, name: 'changed' }), 'IDEMPOTENCY_CONFLICT');
    const list = await call('attachment_list', { id });
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].name, meta.name);
    assert.equal(list.items[0].upload_key, undefined);
    const target = { id, file_id: saved.id };
    if (previousOwner) {
      expectError(
        await call('attachment_download', { id: previousOwner, file_id: saved.id }),
        'NOT_FOUND',
      );
      expectError(
        await call('attachment_remove', {
          id: previousOwner,
          file_id: saved.id,
          expected_revision: saved.revision,
          mutation_key: 'wrong_owner_' + n,
        }),
        'NOT_FOUND',
      );
    }
    previousOwner = id;
    const download = await send('attachment_download', JSON.stringify(target));
    assert.equal(download.headers.get('content-type'), 'application/octet-stream');
    assert.ok(download.headers.get('content-disposition').startsWith('attachment;'));
    assert.equal(await download.text(), content);
    assert.equal((await call('get', { id })).record.revision, record.revision);
    if (n === 1) {
      const abandoned = { ...meta, mutation_key: 'abandoned_file' };
      expectError(await upload(abandoned, {}, 'short'), 'INVALID_ARGUMENT');
      const bucket = await mf.getR2Bucket('LIFEOS_ATTACHMENTS');
      const pending = await db
        .prepare("SELECT id FROM lifeos_attachments WHERE state='pending'")
        .first();
      await bucket.put('lifeos/attachments/v1/' + pending.id, content);
      assert.equal(await collectExpiredAttachments(db, bucket), 0);
      await db.prepare("UPDATE lifeos_attachments SET updated_at='2020-01-01T00:00:00Z'").run();
      assert.equal(await collectExpiredAttachments(db, bucket), 1);
      assert.equal(await collectExpiredAttachments(db, bucket), 0);
      expectError(await upload(abandoned), 'INVALID_STATE');
      assert.equal((await call('attachment_list', { id })).items.length, 1);
      assert.equal((await bucket.list()).objects.length, 1);
      const archived = await call('archive', {
        id,
        expected_revision: record.revision,
        mutation_key: 'archive_file_owner',
      });
      assert.equal(archived.status, 'ok', JSON.stringify(archived));
      expectError(await call('attachment_list', { id }), 'INVALID_REFERENCE');
      expectError(await call('attachment_download', target), 'INVALID_REFERENCE');
      expectError(await upload(), 'INVALID_REFERENCE');
      const restored = await call('restore', {
        id,
        expected_revision: archived.record.revision,
        mutation_key: 'restore_file_owner',
      });
      assert.equal(restored.status, 'ok', JSON.stringify(restored));
      const replay = await upload();
      assert.equal(replay.id, saved.id);
      assert.equal(replay.replayed, true);
      expectError(await upload({ ...meta, mutation_key: 'stale_owner_revision' }), 'REVISION_CONFLICT');
      assert.equal((await call('attachment_list', { id })).items.length, 1);
    }
    const removal = {
      ...target,
      expected_revision: saved.revision,
      mutation_key: 'remove_fixture_' + n,
    };
    expectError(
      await call('attachment_remove', { ...removal, expected_revision: 1 }),
      'REVISION_CONFLICT',
    );
    assert.equal((await call('attachment_remove', removal)).status, 'ok');
    assert.equal((await call('attachment_remove', removal)).replayed, true);
    expectError(await call('attachment_download', target), 'NOT_FOUND');
    assert.deepEqual((await call('attachment_list', { id })).items, []);
  }
  assert.equal((await (await mf.getR2Bucket('LIFEOS_ATTACHMENTS')).list()).objects.length, 0);
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, []);
});
