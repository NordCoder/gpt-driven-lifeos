import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completionUndoRequest } from './ui/features/task-mutations/undo-request.mjs';

test('undo uses the confirmed tree revision including a recurrent successor', () => {
  const operation = { operation: 'complete_tree', record: { id: 'root', revision: 3 } };
  const result = { records: [
    { id: 'root', title: 'Root', revision: 4, data: { status: 'done' } },
    { id: 'child', title: 'Child', revision: 7, data: { status: 'done' } },
  ] };
  assert.deepEqual(completionUndoRequest(operation, result, 'undo_key'), {
    op: 'restore_tree', title: 'Root', ids: ['root', 'child'],
    args: { id: 'root', expected_revision: 4, mutation_key: 'undo_key' },
  });
  const successor = { id: 'successor', title: 'Root', revision: 1, data: { status: 'todo', repeat: 'weekly' } };
  assert.deepEqual(completionUndoRequest(operation, { records: [...result.records, successor] }, 'key'), {
    op: 'restore_tree', title: 'Root', ids: ['root', 'child', 'successor'],
    args: { id: 'root', expected_revision: 4, mutation_key: 'key' },
  });
  assert.equal(completionUndoRequest({ ...operation, operation: 'update' }, result, 'key'), null);
  assert.equal(completionUndoRequest(operation, { records: [] }, 'key'), null);
});
