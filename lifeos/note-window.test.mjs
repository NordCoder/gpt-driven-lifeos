import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readDocument } from './ui/features/notes/read-document.mjs';
import { mergeConfirmedRecords } from './ui/app/model/record-cache.mjs';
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

test('if a note changes during the read, restart once at byte zero with a fresh index', async () => {
  const next = {
    ...record,
    revision: 4,
    title: 'Edited',
    body_omitted: false,
    data: { body: 'Current revision' },
  };
  const previews = [];
  let reads = 0;
  let indexes = 0;
  const snapshot = await queryView('note:' + meta.id, {
    list: async ({ kind }) => {
      if (kind === 'NoteFolder') return { items: [] };
      return { items: [++indexes === 1 ? record : next] };
    },
    request: async (op) => {
      if (op === 'get') return ++reads === 1 ? opening : { record: next };
      assert.equal(op, 'note_read');
      throw Object.assign(new Error(), { code: 'STALE_CURSOR' });
    },
    onNotePreview: (row) => previews.push(row?.revision ?? null),
  });
  assert.equal(reads, 2);
  assert.equal(indexes, 2);
  assert.deepEqual(previews, [3, null, 4]);
  assert.equal(snapshot.records.JournalEntry[0], next);
});

test('a changing document retries once, and never after navigation or a failed access check', async () => {
  for (const [code, current, expected] of [
    ['STALE_CURSOR', true, 2],
    ['STALE_CURSOR', false, 1],
    ['NOT_FOUND', true, 1],
  ]) {
    let calls = 0;
    let active = true;
    await assert.rejects(
      queryView('note:' + meta.id, {
        list: async () => ({ items: [] }),
        isCurrent: () => active,
        request: async (op) => {
          if (op === 'get') {
            assert.ok(++calls <= expected);
            return opening;
          }
          active = current;
          throw Object.assign(new Error(), { code });
        },
      }),
      { code },
    );
    assert.equal(calls, expected);
  }
});

test(
  'a newly locked folder invalidates the opening preview without waiting for the tail',
  { timeout: 2000 },
  async () => {
    const end = Promise.withResolvers();
    const locked = { ...record, data: { folder: 'Private' } };
    const query = queryView('note:' + meta.id, {
      list: async ({ kind }) =>
        kind === 'NoteFolder'
          ? { items: [], folder_locks: [{ path: 'Private', locked: true }] }
          : { items: [] },
      request: async (op) => (op === 'get' ? { ...opening, record: locked } : end.promise),
    });
    await assert.rejects(query, { code: 'NOTE_UNAVAILABLE' });
    end.resolve(continuation);
  },
);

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

test('metadata receipts keep the confirmed editor body only for the same document and digest', () => {
  const prior = { ...record, body_omitted: false, data: { ...record.data, body } };
  const receipt = {
    ...record,
    revision: 4,
    title: 'Pinned',
    data: { ...record.data, favorite: true },
  };
  const merge = (previous, next) =>
    mergeConfirmedRecords(
      { JournalEntry: [previous] },
      [next],
      'note:' + prior.id,
      'journal',
    ).JournalEntry.find((item) => item.id === next.id);
  const updated = merge(prior, receipt);
  assert.deepEqual(updated, {
    ...receipt,
    body_omitted: false,
    data: { ...receipt.data, body },
  });
  assert.equal(receipt.data.body, undefined);
  assert.equal(prior.data.favorite, undefined);
  for (const change of [
    { id: 'los_' + 'd'.repeat(32) },
    { body_sha256: 'a'.repeat(64) },
    { body_sha256: null },
    { body_bytes: meta.body_bytes - 1 },
    { data: { ...receipt.data, folder: 'Other' } },
  ]) {
    const next = { ...receipt, ...change };
    assert.deepEqual(merge(prior, next), next);
  }
  assert.deepEqual(merge({ ...prior, area_id: 'los_' + '1'.repeat(32) }, receipt), receipt);
  assert.deepEqual(merge(record, receipt), receipt);
  assert.deepEqual(merge({ ...prior, body_omitted: true }, receipt), receipt);
});
