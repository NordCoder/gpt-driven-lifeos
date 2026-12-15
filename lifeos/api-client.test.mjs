import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, isUnknownOutcome, LifeOSApiError } from './ui/shared/api/client.mjs';
import { readAll, PAGE_SIZE, VIEW_RECORD_LIMIT } from './ui/shared/api/pagination.mjs';

test('API preserves the same-origin JSON protocol and never retries a write implicitly', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  const args = { id: 'synthetic-task', expected_revision: 3, mutation_key: 'stable_retry_001', data: { status: 'done' } };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    throw new Error('response lost');
  };
  await assert.rejects(api('update', args), (error) => isUnknownOutcome(error));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/lifeos/v1/update');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.headers['X-LifeOS-Client'], '1');
  assert.deepEqual(JSON.parse(calls[0].options.body), args);

  globalThis.fetch = async () => Response.json({
    status: 'error', request_id: 'synthetic-request',
    error: { code: 'REVISION_CONFLICT', field: 'expected_revision' },
  });
  await assert.rejects(api('update', args), (error) => {
    assert.ok(error instanceof LifeOSApiError);
    assert.equal(error.code, 'REVISION_CONFLICT');
    assert.equal(error.field, 'expected_revision');
    assert.equal(error.requestId, 'synthetic-request');
    assert.equal(isUnknownOutcome(error), false);
    return true;
  });

  globalThis.fetch = async () => Response.json({ unexpected: true });
  await assert.rejects(api('update', args), (error) => isUnknownOutcome(error));
  globalThis.fetch = async () => Response.json({
    status: 'error', error: { code: 'OUTCOME_UNKNOWN' },
  });
  await assert.rejects(api('update', args), (error) => isUnknownOutcome(error));

  globalThis.fetch = async () => Response.json({
    status: 'ok', request_id: 'synthetic-request', record: { id: 'synthetic-task' },
  });
  assert.equal((await api('update', args)).record.id, 'synthetic-task');
});

test('pagination preserves filters, respects the bounded view size and reports partial results', async () => {
  let total = 0;
  const calls = [];
  const result = await readAll({ kind: 'Task', project_id: 'synthetic-project' }, {
    list: async (args) => {
      calls.push(args);
      const items = Array.from({ length: args.limit }, () => ({ id: String(total++) }));
      return { items, next_cursor: 'cursor-' + total };
    },
  });
  assert.equal(result.items.length, VIEW_RECORD_LIMIT);
  assert.equal(result.partial, true);
  assert.equal(result.next_cursor, 'cursor-250');
  const more = await readAll({ kind:'Task', project_id:'synthetic-project' }, {
    cursor: result.next_cursor,
    list: async (args) => {
      assert.equal(args.cursor, 'cursor-250');
      assert.equal(args.project_id, 'synthetic-project');
      return {items:[{id:'251'}],next_cursor:null};
    }
  });
  assert.deepEqual(more, { items:[{id:'251'}], partial:false });
  assert.equal(calls.length, Math.ceil(VIEW_RECORD_LIMIT / PAGE_SIZE));
  assert.equal(calls[0].cursor, null);
  assert.equal(calls[1].cursor, 'cursor-50');
  assert.ok(calls.every((args) => args.full && args.project_id === 'synthetic-project' && args.limit <= PAGE_SIZE));
});

test('pagination returns complete short lists and rejects a repeated cursor', async () => {
  const result = await readAll({ kind: 'Task' }, {
    list: async () => ({ items: [{ id: 'one' }], next_cursor: null }),
  });
  assert.deepEqual(result, { items: [{ id: 'one' }], partial: false });
  await assert.rejects(readAll({ kind: 'Task' }, {
    list: async () => ({ items: [], next_cursor: 'repeated' }),
  }), { code: 'INVALID_RESPONSE' });
});
