import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from './ui/shared/api/client.mjs';

const task = { id: 'target', kind: 'Task', revision: 5 };
const child = { id: 'child', kind: 'Task', revision: 8 };
const base = { id: task.id, expected_revision: 4 };
const sibling = { id: 'adjacent', kind: 'Task', revision: 3 };
const rankedMove = {
  ...base,
  sibling_positions: [{ id: sibling.id, expected_revision: 2, position: 1024 }],
};
const note = { id: 'note', kind: 'JournalEntry', revision: 3 };
const folder = { id: 'folder', kind: 'NoteFolder', revision: 10 };
const folderMove = {
  source: 'Before',
  destination: 'After',
  note_scope: 'journal',
  members: [folder, note].map(({ id, kind, revision }) => ({
    id,
    kind,
    expected_revision: revision - 1,
    folder: 'Before',
  })),
};

test('a read never opens a different record under the requested identity', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ status: 'ok', ...note, record: child }),
  );
  for (const op of ['get', 'note_stat']) {
    await assert.rejects(api(op, { id: 'different' }), { code: 'INVALID_RESPONSE' });
  }
});

const mismatches = [
  [
    'create',
    { kind: 'Task', title: 'Test', data: {} },
    { record: note },
    { record: { ...task, revision: 1 } },
  ],
  ['update', base, { record: child }, { record: task }],
  ['update', base, { record: { ...task, revision: 4 } }, { record: task }],
  ['note_replace', { id: note.id, expected_revision: 2 }, { record: folder }, { record: note }],
  ['archive', base, { record: { id: '' } }, { record: task }],
  ['restore', base, { record: child }, { record: task }],
  ['move_tree', base, { records: [child] }, { records: [child, task] }],
  ['move_tree', base, { records: [null, task] }, { records: [task] }],
  ['move_tree', rankedMove, { records: [task, child] }, { records: [child, sibling, task] }],
  [
    'move_tree',
    rankedMove,
    { records: [task, { ...sibling, revision: 2 }] },
    { records: [task, sibling] },
  ],
  ['restore_tree', base, { records: [task, task] }, { records: [task] }],
  ['complete_tree', base, { records: [task, note] }, { records: [task, child] }],
  ['move_note_folder', folderMove, { records: [folder] }, { records: [note, folder] }],
  [
    'archive_note_folder',
    { ...folderMove, destination: undefined },
    { records: [note, task] },
    { records: [folder, note] },
  ],
];

for (const [index, [op, args, mismatch, receipt]] of mismatches.entries()) {
  test(
    op + ' retains an unconfirmed write through an inconsistent receipt #' + index,
    async (t) => {
      const input = { ...args, mutation_key: 'receipt_mismatch_' + index };
      const calls = [];
      const replies = [
        Response.json({ status: 'ok', ...mismatch }),
        new Response('Unauthorized', { status: 401 }),
        Response.json({ status: 'ok', ...receipt, replayed: true }),
      ];
      t.mock.method(globalThis, 'fetch', async (_, options) => {
        calls.push(options.body);
        return replies[calls.length - 1];
      });
      await assert.rejects(api(op, input), { code: 'NETWORK_UNKNOWN' });
      assert.equal(calls.length, 1);
      await assert.rejects(api(op, input), { code: 'OUTCOME_UNKNOWN' });
      const result = await api(op, input);
      assert.deepEqual(result, { status: 'ok', ...receipt, replayed: true });
      assert.deepEqual(calls, Array(3).fill(JSON.stringify(input)));
    },
  );
}

test('completion can return only open descendants of an already terminal task', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'ok', records: [child] }));
  for (const op of ['complete_tree', 'restore_tree']) {
    const result = await api(op, { ...base, mutation_key: 'descendants_' + op });
    assert.deepEqual(result.records, [child]);
  }
});

for (const [status, code] of [
  [401, 'AUTH_REQUIRED'],
  [403, 'ACCESS_DENIED'],
]) {
  test(
    'HTTP ' +
      status +
      ' rejects immediately without waiting for a body or clearing a prior unknown outcome',
    async (t) => {
      const input = { ...base, mutation_key: 'access_response_' + status };
      let parseAttempts = 0;
      let result;
      t.mock.method(globalThis, 'fetch', async () => result);
      const denied = {
        status,
        ok: false,
        json: () => {
          parseAttempts++;
          throw new Error('Bad error page');
        },
      };
      result = denied;
      await assert.rejects(api('update', input), { code });
      result = Response.json({ status: 'ok', record: child });
      await assert.rejects(api('update', input), { code: 'NETWORK_UNKNOWN' });
      result = denied;
      await assert.rejects(api('update', input), { code: 'OUTCOME_UNKNOWN' });
      result = Response.json({ status: 'ok', record: task, replayed: true });
      assert.equal((await api('update', input)).record.id, input.id);
      assert.equal(parseAttempts, 0);
    },
  );
}
