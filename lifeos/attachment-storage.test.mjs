import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  uploadAttachment,
  downloadAttachment,
  deleteAttachment,
  MAX_ATTACHMENT_BYTES,
} from './application/attachment-storage.mjs';

const encode = (value) => new TextEncoder().encode(value);
const hash = (data) => createHash('sha256').update(data).digest('hex');
const stream = (data) => new Response(data).body;
const bytes = encode('<svg onload="alert(1)"/>');
const row = {
  id: 'los_' + 'a'.repeat(32),
  state: 'pending',
  name: "тест (A)'%.svg",
  mime: 'image/svg+xml',
  size: bytes.length,
  sha256: hash(bytes),
};
const ready = { ...row, state: 'ready' };
const key = 'lifeos/attachments/v1/' + row.id;

function bucket() {
  const values = new Map();
  return {
    values,
    async put(id, data, options) {
      assert.equal(id, key);
      assert.deepEqual(options.onlyIf, { etagDoesNotMatch: '*' });
      assert.equal(options.sha256, hash(data));
      if (values.has(id)) return null;
      values.set(id, data.slice());
      return { size: data.length };
    },
    async get(id) {
      const data = values.get(id);
      return data ? { size: data.length, body: stream(data) } : null;
    },
    async delete(id) {
      values.delete(id);
    },
  };
}

test('attachment storage recovers lost writes and forces private binary downloads', async () => {
  const storage = bucket();
  const lost = {
    ...storage,
    async put(...args) {
      await storage.put(...args);
      throw Error('lost');
    },
  };
  await assert.rejects(uploadAttachment(lost, row, stream(bytes)), /lost/);
  const receipt = await uploadAttachment(storage, row, stream(bytes));
  assert.deepEqual(receipt, { id: row.id, size: row.size, sha256: row.sha256 });
  assert.equal(storage.values.size, 1);
  const response = await downloadAttachment(storage, ready);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  const headers = response.headers;
  assert.equal(headers.get('content-type'), 'application/octet-stream');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('content-length'), String(bytes.length));
  assert.equal(headers.get('cache-control'), 'private, no-store');
  assert.match(headers.get('content-security-policy'), /sandbox/);
  assert.equal(
    headers.get('content-disposition'),
    `attachment; filename="download"; filename*=UTF-8''%D1%82%D0%B5%D1%81%D1%82%20%28A%29%27%25.svg`,
  );
  await assert.rejects(deleteAttachment(storage, ready), /INVALID_STATE/);
  await deleteAttachment(storage, { ...ready, state: 'deleting' });
  assert.equal(storage.values.size, 0);
  await assert.rejects(downloadAttachment(storage, ready), /NOT_FOUND/);
});

test('reject unsafe names, identifiers and wrong lifecycle states before touching storage', async () => {
  const storage = bucket();
  for (const name of [
    '../foo',
    'a\\b',
    'a:b',
    'a\r\nX-Header: 1',
    'a\u202eexe',
    'NUL.txt',
    '.',
    'bad"',
    'a\ud800',
    'é'.repeat(101),
  ]) {
    await assert.rejects(
      uploadAttachment(storage, { ...row, name }, stream(bytes)),
      /INVALID_ARGUMENT/,
    );
  }
  await assert.rejects(
    uploadAttachment(storage, { ...row, id: '../foo' }, stream(bytes)),
    /INVALID_ARGUMENT/,
  );
  await assert.rejects(downloadAttachment(storage, row), /INVALID_STATE/);
  await assert.rejects(uploadAttachment(storage, ready, stream(bytes)), /INVALID_STATE/);
  assert.equal(storage.values.size, 0);
});

test('cancel overflow and reject truncated, oversized or corrupted objects in both directions', async () => {
  const storage = bucket();
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.enqueue(encode('!'));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(uploadAttachment(storage, row, body), /INVALID_ARGUMENT/);
  assert.ok(cancelled);
  await assert.rejects(
    uploadAttachment(storage, { ...row, size: MAX_ATTACHMENT_BYTES + 1 }, stream(bytes)),
    /INVALID_ARGUMENT/,
  );
  await assert.rejects(uploadAttachment(storage, row, stream(bytes.slice(1))), /INVALID_ARGUMENT/);
  const corrupt = new Uint8Array(row.size);
  await assert.rejects(uploadAttachment(storage, row, stream(corrupt)), /INVALID_ARGUMENT/);
  assert.equal(storage.values.size, 0);
  storage.values.set(key, corrupt);
  await assert.rejects(uploadAttachment(storage, row, stream(bytes)), /INVALID_ARGUMENT/);
  assert.deepEqual(storage.values.get(key), corrupt);
  await assert.rejects(downloadAttachment(storage, ready), /INVALID_ARGUMENT/);
  storage.values.set(key, bytes.slice(1));
  await assert.rejects(downloadAttachment(storage, ready), /INVALID_STATE/);
});
