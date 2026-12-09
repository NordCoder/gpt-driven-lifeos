import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeTaskSources, missingTaskSources, readTaskSources } from './ui/entities/task/task-sources.mjs';

test('missing task sources are deduplicated and never replace a known project with its area', () => {
  const tasks = [
    { project_id: 'p', area_id: 'a' },
    { project_id: 'p' },
    { area_id: 'a' },
    { area_id: 'known' },
    {},
  ];
  assert.deepEqual(missingTaskSources(tasks, { Area: [{ id: 'known' }] }), [
    { kind: 'Area', id: 'a' },
    { kind: 'Project', id: 'p' },
  ]);
});

test('missing source reads are bounded and reject mismatched records and failed reads', async () => {
  const references = Array.from({ length: 10 }, (_, i) => ({ kind: 'Project', id: String(i) }));
  let pending = 0;
  let peak = 0;
  const records = await readTaskSources(references, async (op, { id }) => {
    assert.equal(op, 'get');
    peak = Math.max(peak, ++pending);
    await Promise.resolve();
    pending--;
    if (id === '2') throw Error('unavailable');
    return { record: { id, kind: id === '3' ? 'Task' : 'Project', title: id } };
  });
  assert.equal(peak, 4);
  assert.equal(records.length, 8);
  assert.ok(records.every((record) => record.kind === 'Project'));
});

test('cancelled source read cannot publish records or start additional requests', async () => {
  let current = true;
  let calls = 0;
  const refs = Array.from({ length: 10 }, (_, i) => ({ kind: 'Project', id: String(i) }));
  const records = await readTaskSources(
    refs,
    async (_, { id }) => {
      calls++;
      await Promise.resolve();
      current = false;
      return { record: { kind: 'Project', id } };
    },
    () => current,
  );
  assert.equal(calls, 4);
  assert.deepEqual(records, []);
});

test('supplemented records do not overwrite a newer confirmed catalog', () => {
  const old = { id: 'p', kind: 'Project', title: 'old' };
  const fresh = { ...old, title: 'new' };
  const extra = { ...old, id: 'q' };
  const catalog = { Project: [fresh], Goal: [{ id: 'g' }] };
  assert.deepEqual(mergeTaskSources(catalog, [old, extra]), {
    Project: [fresh, extra],
    Area: [],
    Goal: catalog.Goal,
  });
  assert.deepEqual(catalog.Project, [fresh]);
});
