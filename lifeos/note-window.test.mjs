import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readDocument } from './ui/features/notes/read-document.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';

const prefix = '\ufeff' + 'Я'.repeat(4094);
const tail = '🌙\r\n\n  ';
const body = prefix + tail;
const meta = {
  id: 'los_' + 'b'.repeat(32),
  revision: 3,
  body_bytes: Buffer.byteLength(body),
  body_sha256: createHash('sha256').update(body).digest('hex'),
};
const record = {
  ...meta,
  kind: 'JournalEntry',
  body_omitted: true,
  data: { date: '2026-11-30' },
  title: 'Journal',
};
const opening = {
  record,
  note_chunk: { ...meta, text: prefix, offset_bytes: 0, eof: false, next_cursor: 'opaque' },
};
const continuation = {
  ...meta,
  text: tail,
  offset_bytes: Buffer.byteLength(prefix),
  eof: true,
  next_cursor: null,
};

test('a document preview arrives before the tail and index without changing the editable cache', async () => {
  const end = Promise.withResolvers();
  const rendered = Promise.withResolvers();
  const list = Promise.withResolvers();
  const view = queryView('note:' + meta.id, {
    list: () => list.promise,
    request: async (op, args) => {
      if (op === 'get') {
        assert.deepEqual(args, { id: meta.id, note_window: true });
        return opening;
      }
      assert.equal(op, 'note_read');
      assert.deepEqual(args, { id: meta.id, revision: 3, cursor: 'opaque', current: true });
      return end.promise;
    },
    onNotePreview: (row, text) => rendered.resolve({ row, text }),
  });
  const preview = await rendered.promise;
  assert.equal(preview.row, record);
  assert.equal(preview.text === prefix, true);
  assert.equal(record.data.body, undefined);
  list.resolve({ items: [record], partial: false });
  end.resolve(continuation);
  const [complete] = (await view).records.JournalEntry;
  assert.equal(complete.data.body === body, true);
  assert.equal(complete.body_omitted, false);
  assert.equal(record.data.body, undefined);
});

test('wrong revision, gaps, non-progress, invalid EOF and corrupt bytes never become editable', async () => {
  for (const invalid of [
    { id: 'other' },
    { revision: 4 },
    { offset_bytes: prefix.length },
    { body_sha256: '0'.repeat(64) },
    { body_bytes: 0 },
    { text: '' },
    { next_cursor: 'another' },
    { eof: false },
  ]) {
    await assert.rejects(
      readDocument(opening, {
        request: async () => ({ ...continuation, ...invalid }),
      }),
      { code: 'NOTE_UNAVAILABLE' },
    );
  }
  await assert.rejects(
    readDocument(opening, {
      request: async () => ({ ...continuation, text: tail.replace('🌙', '🌍') }),
    }),
    { code: 'HASH_MISMATCH' },
  );
  await assert.rejects(readDocument({ record }), { code: 'NOTE_UNAVAILABLE' });
});

test('switching documents drops the preview and stops requesting continuations', async () => {
  let active = true;
  await assert.rejects(
    readDocument(opening, {
      onPreview: () => {
        active = false;
      },
      isCurrent: () => active,
      request: () => assert.fail('obsolete read'),
    }),
    { code: 'NOTE_UNAVAILABLE' },
  );
});

test('a confirmed body can skip the tail on refresh only after a fresh hash check', async () => {
  const previous = { ...meta, title: 'Old title', data: { body } };
  const full = await readDocument(opening, { previous, request: () => assert.fail('cached tail') });
  assert.equal(full.title, record.title);
  assert.equal(full.data.body === body, true);
  let downloads = 0;
  const fresh = await readDocument(opening, {
    previous: { ...previous, data: { body: body.replace('🌙', '🌍') } },
    request: async () => {
      downloads++;
      return continuation;
    },
  });
  assert.equal(downloads, 1);
  assert.equal(fresh.data.body === body, true);
});
