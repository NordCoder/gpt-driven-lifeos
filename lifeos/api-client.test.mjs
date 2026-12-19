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
  const result = await readAll({ kind: 'Expense', project_id: 'synthetic-project' }, {
    list: async (args) => {
      calls.push(args);
      const items = Array.from({ length: args.limit }, () => ({ id: String(total++) }));
      return { items, next_cursor: 'cursor-' + total };
    },
  });
  assert.equal(result.items.length, VIEW_RECORD_LIMIT);
  assert.equal(result.partial, true);
  assert.equal(result.next_cursor, 'cursor-250');
  const more = await readAll({ kind:'Expense', project_id:'synthetic-project' }, {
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

test('task pagination follows every cursor beyond the view window with its original scope', async () => {
  const count = VIEW_RECORD_LIMIT * 2 + 1;
  const source = { kind: 'Task', project_id: 'p', query: 'example', archived_only: true };
  const result = await readAll(source, {
    list: async (args) => {
      const first = Number(args.cursor);
      assert.deepEqual(args, { ...source, full: true, limit: PAGE_SIZE, cursor: first ? String(first) : null });
      const end = Math.min(count, first + PAGE_SIZE);
      return {
        items: Array.from({ length: end - first }, (_, index) => ({ id: String(first + index) })),
        next_cursor: end < count ? String(end) : null,
      };
    },
  });
  assert.equal(result.partial, false);
  assert.equal(result.next_cursor, undefined);
  assert.deepEqual(result.items.map(item => +item.id), Array.from({ length: count }, (_, i) => i));
});

test('task pagination rejects a failed continuation instead of caching an incomplete list', async () => {
  const request = readAll({ kind: 'Task' }, {
    list: async ({ cursor }) => {
      if (cursor === 'next') throw new Error('offline');
      return { items: [{ id: 'one' }], next_cursor: 'next' };
    },
  });
  await assert.rejects(request, /offline/);
  await assert.rejects(readAll({ kind: 'Task' }, {
    list: async () => ({ items: [], next_cursor: '' }),
  }), { code: 'INVALID_RESPONSE' });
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

test('cancelling a paginated read before it starts makes no request', async () => {
  const controller = new AbortController();
  controller.abort();
  let requests = 0;
  await assert.rejects(readAll({ kind: 'Task' }, {
    signal: controller.signal,
    list: async () => {
      requests++;
      return { items: [], next_cursor: null };
    },
  }), { name: 'AbortError' });
  assert.equal(requests, 0);
});

test('a late page from a cancelled source never starts its continuation', async () => {
  const controller = new AbortController();
  const cursors = [];
  await assert.rejects(readAll({ kind: 'Task' }, {
    signal: controller.signal,
    list: async ({cursor}) => {
      cursors.push(cursor);
      controller.abort();
      return { items: [{ id: 'one' }], next_cursor: cursor ? null : 'next' };
    },
  }), { name: 'AbortError' });
  assert.deepEqual(cursors, [null]);
});

test('list cancellation reaches fetch without interrupting an acknowledged write', async (t) => {
  const controller = new AbortController();
  const signals = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    signals.push(options.signal);
    if (url.endsWith('/list')) {
      controller.abort();
      throw controller.signal.reason;
    }
    return Response.json({ status: 'ok', record: { id: 'task', kind: 'Task', revision: 3 } });
  });
  await assert.rejects(readAll({ kind: 'Task' }, { signal: controller.signal }), { name: 'AbortError' });
  const reply = await api('update', {
    id: 'task', expected_revision: 2, data: { status: 'todo' }, mutation_key: 'submit_cancel_01',
  }, { signal: controller.signal });
  assert.equal(reply.record.revision, 3);
  assert.deepEqual(signals, [controller.signal, undefined]);
});

test('cancelled record lookups neither start nor publish late responses', async (t) => {
  const calls = [];
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    assert.equal(signal, controller.signal);
    calls.push(url);
    controller.abort();
    return Response.json({ status: 'ok', record: { id: 'one' } });
  });
  const options = { signal: controller.signal };
  await assert.rejects(api('get', { id: 'one' }, options), { name: 'AbortError' });
  await assert.rejects(api('note_stat', { id: 'two' }, options), { name: 'AbortError' });
  assert.deepEqual(calls, ['/api/lifeos/v1/get']);
});
