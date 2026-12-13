import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAttachmentMutations } from './ui/features/attachments/attachment-mutations.mjs';
import { createMutationMarkers } from './ui/shared/api/mutation-markers.mjs';
import { currentAttachmentList, validAttachmentList } from './ui/features/attachments/attachment-list.mjs';

const owner = 'los_' + '1'.repeat(32);
const other = 'los_' + '2'.repeat(32);
const fileId = 'los_' + '3'.repeat(32);
const file = new File(['private synthetic file'], 'fixture.txt', { type: 'text/plain' });
const upload = {
  action: 'upload',
  file,
  args: { id: owner, expected_revision: 1, mutation_key: 'upload_test_key' },
};
const remove = {
  action: 'remove',
  args: { id: owner, file_id: fileId, expected_revision: 2, mutation_key: 'remove_test_key' },
};
const receipt = { id: fileId, revision: 2 };

function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, error) => {
    resolve = ok;
    reject = error;
  });
  return { promise, resolve, reject };
}

function harness(request, extra = {}) {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const markers = createMutationMarkers(storage);
  const registry = createAttachmentMutations({
    request,
    begin: markers.begin,
    settle: markers.settle,
    ...extra,
  });
  return { registry, markers, storage, values };
}

test('attachment writes retain their exact request across unknown, retry and remount', async () => {
  const entered = [deferred(), deferred()];
  const gates = [deferred(), deferred()];
  const calls = [];
  const { registry, markers, storage, values } = harness((action, args, body) => {
    const index = calls.length;
    calls.push({ action, args, body });
    entered[index].resolve();
    return gates[index].promise;
  });
  const transitions = [];
  const unsubscribe = registry.subscribe(() => transitions.push(registry.snapshot(owner).phase));
  assert.equal(registry.snapshot(owner).phase, 'idle');
  assert.equal(registry.snapshot(owner), registry.snapshot(owner));
  const pending = registry.start(owner, upload);
  assert.equal(registry.snapshot(owner).phase, 'sending');
  assert.equal(registry.start(owner, remove), undefined);
  assert.equal(registry.retry(owner), undefined);
  await entered[0].promise;
  assert.equal(calls[0].args.sha256, createHash('sha256').update('private synthetic file').digest('hex'));
  assert.ok(Object.isFrozen(calls[0].args));
  assert.equal(markers.list().length, 1);
  assert.equal(createMutationMarkers(storage).list()[0].operation, 'attachment_upload');
  assert.ok(!JSON.stringify([...values.values()]).includes('private synthetic file'));
  gates[0].reject(new Error('lost receipt'));
  await pending;
  assert.equal(registry.snapshot(owner).phase, 'unknown');
  assert.equal(registry.start(owner, remove), undefined);
  unsubscribe();
  const reopened = registry.snapshot(owner);
  assert.equal(reopened.operation.file, file);
  assert.equal(reopened.operation.args, calls[0].args);
  const replay = registry.retry(owner);
  assert.equal(registry.snapshot(owner).phase, 'sending');
  assert.equal(registry.retry(owner), undefined);
  await entered[1].promise;
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(calls[1].args, calls[0].args);
  gates[1].resolve({ ...receipt, replayed: true });
  await replay;
  assert.equal(registry.snapshot(owner).phase, 'confirmed');
  assert.equal(registry.snapshot(owner).receipt.id, fileId);
  assert.equal(registry.snapshot(owner).operation, undefined);
  assert.deepEqual(markers.list(), []);
  assert.deepEqual(transitions, ['sending', 'unknown']);
});

test('retry preserves uncertainty on preflight denial and malformed or wrong-file receipts', async () => {
  let count = 0;
  const args = [];
  const { registry, markers } = harness(async (action, data) => {
    assert.equal(action, 'remove');
    args.push(data);
    switch (++count) {
      case 1:
        throw new Error('lost');
      case 2:
        throw Object.assign(new Error(), { code: 'AUTH_REQUIRED' });
      case 3:
        return { id: other };
      default:
        return { id: fileId, replayed: true };
    }
  });
  await registry.start(owner, remove);
  for (let n = 0; n < 2; n++) {
    assert.equal(registry.snapshot(owner).phase, 'unknown');
    assert.equal(markers.list()[0].operation, 'attachment_remove');
    await registry.retry(owner);
  }
  assert.equal(registry.snapshot(owner).phase, 'unknown');
  assert.equal(markers.list().length, 1);
  await registry.retry(owner);
  assert.equal(registry.snapshot(owner).phase, 'confirmed');
  assert.equal(markers.list().length, 0);
  assert.equal(count, 4);
  assert.ok(args.every((value) => value === args[0]));
});

test('a definite rejection releases the record without blocking independent operations', async () => {
  const held = deferred();
  const { registry, markers } = harness(async (_action, args) => {
    if (args.id === owner) return held.promise;
    return { id: fileId };
  });
  const pending = registry.start(owner, remove);
  const independent = { ...remove, args: { ...remove.args, id: other, mutation_key: 'other_key' } };
  await registry.start(other, independent);
  assert.equal(registry.snapshot(other).phase, 'confirmed');
  assert.equal(registry.snapshot(owner).phase, 'sending');
  assert.equal(markers.list().length, 1);
  held.reject(Object.assign(new Error(), { code: 'REVISION_CONFLICT' }));
  await pending;
  assert.deepEqual(registry.snapshot(owner), { phase: 'rejected', error: 'REVISION_CONFLICT' });
  assert.equal(registry.retry(owner), undefined);
  assert.equal(markers.list().length, 0);
  assert.throws(() => registry.start(owner, independent), /owner mismatch/);
});

test('unreadable File fails locally without issuing or persisting a mutation', async () => {
  const { registry, markers } = harness(
    () => {
      assert.fail('Unexpected request');
    },
    { hash: async () => { throw new Error('file unavailable'); } },
  );
  await registry.start(owner, upload);
  assert.deepEqual(registry.snapshot(owner), { phase: 'rejected', error: 'FILE_READ_FAILED' });
  assert.deepEqual(markers.list(), []);
});

test('list snapshots never cross an owner, mutation, cursor or refresh generation', () => {
  const state = { phase: 'idle' };
  const key = { id: owner, state, cursor: null, attempt: 0 };
  const result = { items: [], partial: false, next_cursor: null };
  const list = { ...key, phase: 'ready', result };
  assert.equal(currentAttachmentList(list, key), list);
  assert.equal(currentAttachmentList(null, key), null);
  for (const patch of [
    { id: other },
    { state: { phase: 'confirmed' } },
    { state: { phase: 'sending' } },
    { cursor: fileId },
    { attempt: 1 },
  ])
    assert.equal(currentAttachmentList(list, { ...key, ...patch }), null);
  const sending = { ...key, state: { phase: 'sending' } };
  assert.equal(currentAttachmentList({ ...list, ...sending }, sending), null);
});

test('attachment list fails closed on cross-owner, malformed or duplicate metadata', () => {
  const item = { id: fileId, record_id: owner, revision: 2, name: 'file.txt' };
  const result = { items: [item], partial: false, next_cursor: null };
  assert.equal(validAttachmentList(owner, result), true);
  assert.equal(validAttachmentList(owner, { ...result, partial: true, next_cursor: fileId }), true);
  assert.equal(validAttachmentList(other, result), false);
  assert.equal(validAttachmentList(owner, { ...result, items: [item, item] }), false);
  assert.equal(validAttachmentList(owner, { ...result, items: [{ ...item, revision: 1 }] }), false);
  assert.equal(validAttachmentList(owner, { ...result, partial: true, next_cursor: other }), false);
  assert.equal(validAttachmentList(owner, { ...result, items: null }), false);
});
