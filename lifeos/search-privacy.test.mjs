import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './test-fixture.mjs';
import {
  commandResults,
  createCommandList,
  loadCommandIndex,
  mergeSearchSources,
} from './ui/features/workspace-search/command-model.mjs';

test('a long public note must not bring a newly locked note back into search', async (t) => {
  const f = fixture();
  t.after(() => f.sqlite.close());
  const date = '2026-12-03';
  const cached = await f.create('JournalEntry', 'Private fixture', {
    date,
    folder: 'Locked',
    body: 'Private excerpt',
  });
  const result = await f.call('note_import', {
    kind: 'JournalEntry',
    title: 'Visible fixture',
    data: { date, body: 'a'.repeat(69_000) },
    mutation_key: f.mutation(),
  });
  assert.equal(result.status, 'ok');
  const current = { JournalEntry: [cached] };
  const lock = await f.call('folder_lock', {
    action: 'set',
    note_scope: 'journal',
    path: 'Locked',
    proof: 'a'.repeat(64),
    salt: crypto.randomUUID(),
  });
  assert.equal(lock.status, 'ok');

  const list = createCommandList(() => true, f.call);
  const index = await loadCommandIndex(list, () => true, ['JournalEntry']);
  assert.deepEqual(index.partial, ['JournalEntry']);
  assert.deepEqual(
    index.records.JournalEntry.map((row) => row.id),
    [result.record.id],
  );
  assert.equal(index.records.JournalEntry[0].body_omitted, true);
  const sources = mergeSearchSources(current, current, index);
  const hits = (query) => commandResults(query, {}, index, { sources }).filter((hit) => hit.record);
  assert.equal(hits('Private').length, 0);
  assert.deepEqual(
    hits('fixture').map((hit) => hit.record.id),
    [result.record.id],
  );
});

test('pending, failed or bounded note reads never use old note rows for access decisions', () => {
  const current = { JournalEntry: [{ id: 'secret' }], Task: [{ id: 'visible-task' }] };
  for (const index of [
    { records: {}, failed: [], partial: [] },
    { records: {}, failed: ['JournalEntry'], partial: [] },
    { records: { JournalEntry: [] }, partial: ['JournalEntry'] },
  ]) {
    const sources = mergeSearchSources(current, current, index);
    assert.deepEqual(sources.JournalEntry, []);
    assert.deepEqual(sources.Task, current.Task);
  }
});
