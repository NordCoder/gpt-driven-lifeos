import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fixture, expectError, count } from './test-fixture.mjs';
import { MAX_NOTE_BODY_BYTES, NOTE_EDIT_SLOTS } from './domain/note-limits.mjs';
import { callLifeOSTool, lifeosTools } from './mcp.mjs';
import { readFileSync } from 'node:fs';

test('web and MCP notes operations use the documented input schemas', () => {
  const api = JSON.parse(
    readFileSync(new URL('../docs/development/notes.openapi.json', import.meta.url)),
  );
  for (const { name, inputSchema } of lifeosTools.filter((t) =>
    t.name.startsWith('lifeos_note_'),
  )) {
    const op = name.slice(7);
    assert.equal(api.paths['/' + op].post.operationId, op);
    assert.deepEqual(api.components.schemas[op + 'Input'], inputSchema);
  }
});

const hash = (text) => createHash('sha256').update(text).digest('hex');
const size = Buffer.byteLength;
const date = '2026-11-30';
const ok = (result) => {
  assert.equal(result.status, 'ok', result.error?.code);
  return result;
};
function setup() {
  const f = fixture();
  const write = (op, args) => f.call(op, { mutation_key: f.mutation(), ...args });
  const create = async (body = '', data = {}) =>
    ok(
      await write('note_import', {
        kind: 'JournalEntry',
        title: 'Daily',
        data: { date, body, ...data },
      }),
    ).record;
  const begin = async (note, body) =>
    ok(
      await write('note_edit_begin', {
        id: note.id,
        expected_revision: note.revision,
        total_bytes: size(body),
        sha256: hash(body),
      }),
    );
  return { ...f, write, create, begin };
}
test('64984-byte daily note retains exact UTF-8 across append, history and pinned reads', async () => {
  const f = setup();
  const source = '\ufeff  # 30 ноября\r\n' + '🧑‍💻'.repeat(5800) + '\n  ';
  const body = source.padEnd(source.length + 64984 - size(source), ' ');
  const { id } = await f.create(body);
  const stat = ok(await f.call('note_stat', { id }));
  assert.equal(stat.body_bytes, 64984);
  assert.equal(stat.body_sha256, hash(body));
  assert.equal(stat.body, undefined);
  assert.equal(stat.date, date);
  let page = ok(await f.call('note_read', { id, max_bytes: 23 }));
  const key = f.mutation();
  const args = { id, text: '\r\n**end**  ', expected_revision: 1, mutation_key: key };
  const result = ok(await f.call('note_append', args));
  assert.equal(result.appended_bytes, size(args.text));
  assert.equal(result.body_sha256, hash(body + args.text));
  assert.equal(result.revision, 2);
  assert.equal(result.text, undefined);
  expectError(
    await f.call('note_read', { id, revision: 2, cursor: page.next_cursor }),
    'STALE_CURSOR',
  );
  expectError(
    await f.call('note_read', { id: (await f.create('another')).id, cursor: page.next_cursor }),
    'STALE_CURSOR',
  );
  let text = '';
  for (;;) {
    assert.equal(page.revision, 1);
    assert.equal(page.offset_bytes, size(text));
    assert.ok(size(page.text) > 0 && size(page.text) <= 8192);
    text += page.text;
    if (page.eof) {
      assert.equal(page.next_cursor, null);
      break;
    }
    page = ok(await f.call('note_read', { id, cursor: page.next_cursor }));
  }
  assert.equal(text === body, true);
  const changed = ok(
    await f.write('update', {
      id,
      expected_revision: 2,
      data: { favorite: true, folder: 'Notes' },
    }),
  );
  assert.equal(changed.record.body_sha256, result.body_sha256);
  const replay = ok(await f.call('note_append', args));
  assert.equal(replay.replayed, true);
  assert.equal(replay.revision, 2);
  assert.equal(replay.body_sha256, result.body_sha256);
  expectError(await f.call('note_append', { ...args, text: 'different' }), 'IDEMPOTENCY_CONFLICT');
  expectError(
    await f.write('update', { id, expected_revision: 3, data: { body: '' } }),
    'INVALID_STATE',
  );
  assert.equal(ok(await f.call('get', { id })).record.data.body === body + args.text, true);
  for (const item of ok(await f.call('history', { id })).items)
    assert.equal(item.after.data.body, undefined);
  assert.equal(
    f.sqlite
      .prepare(
        "SELECT count(*) n FROM lifeos_records WHERE json_type(data_json,'$.body') IS NOT NULL",
      )
      .get().n,
    0,
  );
  assert.equal(count(f, 'lifeos_note_bodies'), 3);
  assert.equal(
    f.sqlite
      .prepare(
        "SELECT count(*) n FROM lifeos_changes WHERE json_type(after_json,'$.data.body') IS NOT NULL",
      )
      .get().n,
    0,
  );
});
test('CAS, lost receipt, no-op, size limits and rollback keep the last published bytes', async () => {
  const f = setup(),
    { id } = await f.create('initial');
  const append = (text) => f.write('note_append', { id, expected_revision: 1, text });
  const noop = ok(await append(''));
  assert.equal(noop.revision, 1);
  assert.equal(count(f, 'lifeos_changes'), 1);
  expectError(await append('я'.repeat(4097)), 'CHUNK_TOO_LARGE');
  const results = await Promise.all([append('A'), append('B')]);
  assert.equal(results.filter((r) => r.status === 'ok').length, 1);
  expectError(
    results.find((r) => r.status === 'error'),
    'REVISION_CONFLICT',
  );
  const second = { id, expected_revision: 2, text: 'x', mutation_key: f.mutation() };
  f.fault.batchIndex = 4;
  expectError(await f.call('note_append', second), 'OUTCOME_UNKNOWN');
  assert.equal(count(f, 'lifeos_changes'), 2);
  assert.equal(count(f, 'lifeos_note_bodies'), 2);
  f.fault.batchIndex = null;
  f.fault.afterCommit = true;
  const recovered = ok(await f.call('note_append', second));
  assert.equal(recovered.revision, 3);
  assert.equal(ok(await f.call('note_append', second)).replayed, true);
  f.fault.afterCommit = false;
  const same = { id, expected_revision: 3, text: 'exactly once', mutation_key: f.mutation() };
  const pair = await Promise.all([f.call('note_append', same), f.call('note_append', same)]);
  assert.deepEqual(
    pair.map((r) => ok(r).revision),
    [4, 4],
  );
  assert.equal(pair.filter((r) => r.replayed).length, 1);
  const max = await f.create('🙂'.repeat(MAX_NOTE_BODY_BYTES / 4));
  const tooBig = await f.write('note_append', { id: max.id, expected_revision: 1, text: '1' });
  expectError(tooBig, 'NOTE_TOO_LARGE');
  assert.equal(tooBig.error.total_bytes, MAX_NOTE_BODY_BYTES + 1);
  assert.equal(ok(await f.call('note_stat', { id: max.id })).revision, 1);
});
test('staged replacement validates every offset, digest and revision, with idempotent commit and cleanup', async () => {
  const f = setup(),
    note = await f.create('old'),
    id = note.id;
  const parts = ['Я '.repeat(2000), '\0\n\r\n\\🇫🇷', '\ufeff😀'.repeat(970)];
  const text = parts.join('');
  const { edit_id } = await f.begin(note, text);
  const commit = { edit_id, mutation_key: f.mutation() };
  expectError(await f.call('note_edit_commit', commit), 'INVALID_OFFSET');
  expectError(
    await f.write('note_edit_chunk', { edit_id, offset_bytes: 1, text: 'x' }),
    'INVALID_OFFSET',
  );
  let offset = 0;
  for (const part of parts) {
    const args = { edit_id, offset_bytes: offset, text: part, mutation_key: f.mutation() };
    const result = ok(await f.call('note_edit_chunk', args));
    assert.equal(ok(await f.call('note_edit_chunk', args)).replayed, true);
    expectError(
      await f.call('note_edit_chunk', { ...args, text: 'other' }),
      'IDEMPOTENCY_CONFLICT',
    );
    expectError(
      await f.write('note_edit_chunk', { ...args, mutation_key: f.mutation() }),
      'INVALID_OFFSET',
    );
    offset += size(part);
    assert.equal(result.next_offset_bytes, offset);
    assert.equal(ok(await f.call('note_read', { id })).text, 'old');
  }
  const done = ok(await f.call('note_edit_commit', commit));
  assert.equal(done.body_sha256, hash(text));
  assert.equal(ok(await f.call('note_edit_commit', commit)).replayed, true);
  assert.equal(count(f, 'lifeos_note_chunks'), 0);
  assert.equal(count(f, 'lifeos_note_edits'), 0);
  assert.equal(ok(await f.call('get', { id })).record.data.body === text, true);
  const wrong = await f.begin(done, 'a');
  ok(await f.write('note_edit_chunk', { edit_id: wrong.edit_id, offset_bytes: 0, text: 'b' }));
  expectError(await f.write('note_edit_commit', { edit_id: wrong.edit_id }), 'HASH_MISMATCH');
  ok(await f.write('note_edit_abort', { edit_id: wrong.edit_id }));
  const stale = await f.begin(done, '');
  ok(await f.write('note_append', { id, expected_revision: 2, text: 'later' }));
  expectError(await f.write('note_edit_commit', { edit_id: stale.edit_id }), 'REVISION_CONFLICT');
  ok(await f.write('note_edit_abort', { edit_id: stale.edit_id }));
  const empty = await f.begin({ id, revision: 3 }, '');
  assert.equal(ok(await f.write('note_edit_commit', { edit_id: empty.edit_id })).body_bytes, 0);
  assert.equal(count(f, 'lifeos_changes'), 4);
});
test('stage caps, expiry and folder lock rechecks include hidden and archived notes', async () => {
  const f = setup(),
    note = await f.create('protected', { folder: 'Vault' }),
    id = note.id;
  const { edit_id } = await f.begin(note, 'a');
  for (let i = 1; i < NOTE_EDIT_SLOTS; i++) await f.begin(note, 'b');
  expectError(
    await f.write('note_edit_begin', {
      id,
      expected_revision: 1,
      total_bytes: 1,
      sha256: hash('c'),
    }),
    'LIMIT_EXCEEDED',
  );
  ok(await f.write('note_edit_chunk', { edit_id, offset_bytes: 0, text: 'a' }));
  await f.call('create', {
    mutation_key: f.mutation(),
    kind: 'NoteFolder',
    title: 'Vault',
    data: { folder: 'Vault' },
  });
  ok(
    await f.call('folder_lock', {
      action: 'set',
      note_scope: 'journal',
      path: 'Vault',
      salt: crypto.randomUUID(),
      proof: 'b'.repeat(64),
    }),
  );
  for (const op of ['note_stat', 'note_read']) expectError(await f.call(op, { id }), 'NOT_FOUND');
  expectError(await f.write('note_edit_commit', { edit_id }), 'NOT_FOUND');
  expectError(await f.write('note_append', { id, expected_revision: 1, text: '!' }), 'NOT_FOUND');
  const mcp = (op, args) =>
    callLifeOSTool(
      'lifeos_' + op,
      { name: 'lifeos_' + op, arguments: args },
      f.req(op, args),
      f.env,
    );
  assert.equal(ok(await mcp('note_read', { id })).text, 'protected');
  f.sqlite.exec('UPDATE lifeos_note_edits SET expires_at=0');
  expectError(await f.write('note_edit_commit', { edit_id }), 'NOT_FOUND');
  assert.equal(count(f, 'lifeos_note_chunks'), 0);
  ok(await mcp('archive', { id, expected_revision: 1, mutation_key: f.mutation() }));
  expectError(
    await mcp('note_append', { id, expected_revision: 2, text: '! ', mutation_key: f.mutation() }),
    'INVALID_STATE',
  );
  assert.equal(ok(await mcp('note_read', { id, revision: 1 })).text, 'protected');
});

test('web windows keep UTF-8 atomic and large continuations bound to the current document', async () => {
  const f = setup();
  const body = 'a'.repeat(8191) + '🐱\r\n' + '語'.repeat(90000) + '\n  ';
  const { id } = await f.create(body);
  const open = { id, note_window: true };
  const { record, note_chunk: first } = ok(await f.call('get', open));
  assert.equal(record.body_omitted, true);
  assert.equal('body' in record.data, false);
  assert.equal(first.text.length, 8191);
  assert.equal(first.body_sha256, hash(body));
  assert.equal(first.offset_bytes, 0);
  assert.equal(first.eof, false);
  const next = { id, cursor: first.next_cursor, revision: first.revision, current: true };
  const second = ok(await f.call('note_read', next));
  assert.equal(second.offset_bytes, size(first.text));
  assert.ok(size(second.text) <= 256 * 1024 && size(second.text) > 250 * 1024);
  const last = ok(await f.call('note_read', { ...next, cursor: second.next_cursor }));
  assert.equal(last.eof, true);
  assert.equal(last.next_cursor, null);
  assert.equal(first.text + second.text + last.text === body, true);
  const other = await f.create('');
  const short = ok(await f.call('get', { id: other.id, note_window: true }));
  assert.equal(short.record.data.body, '');
  assert.equal(short.note_chunk, undefined);
  expectError(await f.call('note_read', { ...next, id: other.id }), 'STALE_CURSOR');
  expectError(await f.call('note_read', { ...next, cursor: null }), 'INVALID_ARGUMENT');
  for (const [op, args] of [
    ['get', open],
    ['note_read', next],
  ]) {
    const name = 'lifeos_' + op;
    expectError(
      await callLifeOSTool(name, { name, arguments: args }, f.req(op, args), f.env),
      'INVALID_ARGUMENT',
    );
  }
  await f.update(record, { title: 'Edited while opening' });
  expectError(await f.call('note_read', next), 'STALE_CURSOR');
  const historic = ok(await f.call('note_read', { id, revision: 1, cursor: next.cursor }));
  assert.equal(historic.text.startsWith('🐱\r\n'), true);
  assert.ok(size(historic.text) <= 8192);
});

test('both web window requests respect a folder locked between reads', async () => {
  const f = setup();
  const { id } = await f.create('x'.repeat(9000), { folder: 'Vault' });
  const open = { id, note_window: true };
  const { note_chunk } = ok(await f.call('get', open));
  ok(await f.write('create', { kind: 'NoteFolder', title: 'Vault', data: { folder: 'Vault' } }));
  ok(
    await f.call('folder_lock', {
      action: 'set',
      note_scope: 'journal',
      path: 'Vault',
      salt: crypto.randomUUID(),
      proof: 'a'.repeat(64),
    }),
  );
  expectError(await f.call('get', open), 'NOT_FOUND');
  expectError(
    await f.call('note_read', {
      id,
      current: true,
      revision: 1,
      cursor: note_chunk.next_cursor,
    }),
    'NOT_FOUND',
  );
});
