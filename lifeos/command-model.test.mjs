import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandResults, loadCommandIndex } from './ui/features/workspace-search/command-model.mjs';

test('command results use immediate navigation and replace stale catalog kinds with loaded search data', () => {
  const catalog = { Project: [{ id: 'p', kind: 'Project', title: 'Old project', data: {} }] };
  assert.ok(commandResults('quick capture').some((entry) => entry.action === 'capture'));
  assert.ok(commandResults('calendar').some((entry) => entry.route === 'calendar'));
  assert.ok(commandResults('old project', catalog).some((entry) => entry.record?.id === 'p'));
  assert.equal(commandResults('old project', catalog, { records: { Project: [] } }).length, 0);
});

test('one failed search source does not discard other results', async () => {
  const result = await loadCommandIndex(async ({ kind }) => {
    if (kind === 'Event') throw Error('offline');
    return { items: [], partial: kind === 'Task' };
  });
  assert.deepEqual(result.failed, ['Event']);
  assert.deepEqual(result.partial, ['Task']);
  assert.deepEqual(result.records.Project, []);
});
