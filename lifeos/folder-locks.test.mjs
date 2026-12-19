import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError } from './test-fixture.mjs';
import { executeLifeOS } from './service.mjs';

test('folder privacy follows the primary note space across web surfaces while owner MCP keeps access', async () => {
  const f = fixture();
  const path = 'Private %_';
  const data = { date: '2026-03-01', folder: path + '/Personal', body: 'synthetic locked content' };
  const create = { kind: 'JournalEntry', title: 'Private entry', mutation_key: f.mutation(), data };
  const { record } = await f.call('create', create);
  const publicNote = await f.create('JournalEntry', 'Other', { ...data, folder: path + '2' });
  const area = await f.create('Area', 'Area');
  const sibling = await f.create('JournalEntry', 'Other space', data, { area_id: area.id });
  const args = { note_scope: 'journal', path, proof: 'a'.repeat(64), salt: crypto.randomUUID() };
  const tab = { headers: { 'x-lifeos-session': crypto.randomUUID() } };
  const lock = (action, values = {}) => f.call('folder_lock', { ...args, action, ...values }, tab);
  const acl = await lock('set');
  assert.equal(acl.status, 'ok', JSON.stringify(acl));
  expectError(await lock('set'), 'INVALID_STATE');
  expectError(await lock('set', { path: data.folder }), 'INVALID_STATE');
  const folders = await f.call('list', { kind: 'NoteFolder', note_scope: 'journal' });
  assert.deepEqual(folders.folder_locks, [{ path, salt: args.salt, locked: true }]);
  for (const operation of ['get', 'history', 'note_stat'])
    expectError(await f.call(operation, { id: record.id }), 'NOT_FOUND');
  expectError(await f.call('create', create), 'NOT_FOUND');
  const query = await f.call('list', { query: 'Private' });
  assert.deepEqual(query.items, []);
  const list = await f.call('list', { kind: 'JournalEntry', full: true });
  assert.deepEqual(list.items.map((x) => x.id).sort(), [publicNote.id, sibling.id].sort());
  const titleQuery = { kind: 'JournalEntry', full: true, note_index: true };
  const index = await f.call('list', titleQuery);
  assert.deepEqual(index.items.map((row) => row.id), list.items.map((row) => row.id));
  for (const item of index.items) {
    assert.equal(item.body_omitted, true);
    assert.equal(item.data.body, undefined);
    assert.equal(item.data.folder, item.id === publicNote.id ? path + '2' : data.folder);
  }
  for (const invalid of [{ kind: 'Task' }, { full: false }, { note_index: 'true' }]) {
    expectError(await f.call('list', { ...titleQuery, ...invalid }), 'INVALID_ARGUMENT');
  }
  assert.equal(JSON.stringify(await f.call('activity')).includes(create.title), false);
  assert.notEqual(
    (
      await f.call('update', {
        id: record.id,
        expected_revision: 1,
        data: { folder: null },
        mutation_key: f.mutation(),
      })
    ).status,
    'ok',
  );
  assert.notEqual(
    (
      await f.call('update', {
        id: publicNote.id,
        expected_revision: 1,
        data: { folder: path },
        mutation_key: f.mutation(),
      })
    ).status,
    'ok',
  );
  f.env.LIFEOS_ATTACHMENTS = {};
  expectError(await f.call('attachment_list', { id: record.id }), 'INVALID_REFERENCE');
  const mcp = (operation, input) =>
    executeLifeOS({
      request: f.req(operation),
      env: f.env,
      channel: 'mcp',
      operation,
      loadArgs: () => input,
    });
  expectError(await mcp('folder_lock', args), 'UNSUPPORTED_OPERATION');
  expectError(await mcp('list', titleQuery), 'INVALID_ARGUMENT');
  assert.equal((await mcp('get', { id: record.id })).record.data.body, data.body);
  assert.equal(
    (
      await mcp('update', {
        id: record.id,
        expected_revision: 1,
        data: { body: 'Updated' },
        mutation_key: f.mutation(),
      })
    ).record.revision,
    2,
  );
  expectError(await lock('remove'), 'ACCESS_DENIED');
  expectError(await lock('unlock', { proof: 'b'.repeat(64) }), 'INVALID_ARGUMENT');
  expectError(await lock('unlock'), 'INVALID_STATE');
  f.sqlite.exec('UPDATE lifeos_folder_locks SET retry_at=0');
  assert.equal((await lock('unlock')).status, 'ok');
  assert.equal((await f.call('get', { id: record.id }, tab)).record.data.body, 'Updated');
  expectError(await f.call('get', { id: record.id }), 'NOT_FOUND');
  assert.equal((await lock('lock')).status, 'ok');
  expectError(await f.call('get', { id: record.id }, tab), 'NOT_FOUND');
  assert.equal((await lock('unlock')).status, 'ok');
  assert.equal((await lock('remove')).status, 'ok');
  assert.equal((await f.call('get', { id: record.id })).record.revision, 2);
});

test('only the unlocked tab can replace a password and changing it immediately locks the folder', async () => {
  const f = fixture();
  const path = 'Personal';
  const note = await f.create('JournalEntry', 'Note', { folder: path, date: '2026-03-01', body: 'Synthetic note' });
  const tab = { headers: { 'x-lifeos-session': crypto.randomUUID() } };
  const other = { headers: { 'x-lifeos-session': crypto.randomUUID() } };
  const initial = { proof: 'a'.repeat(64), salt: crypto.randomUUID() };
  const next = { proof: 'b'.repeat(64), salt: crypto.randomUUID() };
  const change = (action, credentials, session = tab) =>
    f.call('folder_lock', { action, note_scope: 'journal', path, ...credentials }, session);
  assert.equal((await change('set', initial)).status, 'ok');
  expectError(await change('change', next), 'ACCESS_DENIED');
  assert.equal((await change('unlock', initial)).status, 'ok');
  expectError(await change('change', next, other), 'ACCESS_DENIED');
  assert.equal((await change('change', next)).status, 'ok');
  expectError(await f.call('get', { id: note.id }, tab), 'NOT_FOUND');
  expectError(await change('unlock', initial), 'INVALID_STATE');
  assert.equal((await change('unlock', next)).status, 'ok');
  assert.equal((await f.call('get', { id: note.id }, tab)).record.id, note.id);
});
