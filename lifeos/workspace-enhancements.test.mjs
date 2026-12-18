import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError } from './test-fixture.mjs';
import { newHabit, setCount, habitReminderWindow } from './domain/habit.mjs';
import { reminderWindow } from './application/reminders.mjs';
import { createFolderMutations } from './ui/features/notes/folder-mutations.mjs';

test('habit alerts follow planned weekdays, time zone and completion without a reminders Area', async () => {
  const f = fixture();
  const day = '2026-12-18';
  const habit = { ...newHabit(day), reminder: { time: '10:15', zone: 'Europe/Moscow' } };
  habit.rules[0].days = 16;
  const row = await f.create('Routine', 'Read', { habit, status: 'active' });
  const due = Date.parse(day + 'T07:15:00Z') / 1000;
  const at = (now) => reminderWindow(f.env.TELEGRAM_COORDINATOR, now);
  assert.equal((await at(due - 1)).upcoming, due);
  assert.equal((await at(due)).due, due);
  assert.equal((await at(due + 900)).due, null);
  assert.equal((await at(due + 86400)).due, null);
  const update = { id: row.id, expected_revision: row.revision };
  for (const reminder of [
    { time: '25:15', zone: 'UTC' },
    { time: '12:00', zone: 'invalid' },
  ]) {
    expectError(
      await f.call('update', {
        ...update,
        mutation_key: crypto.randomUUID(),
        data: { habit: { ...habit, reminder } },
      }),
      'INVALID_ARGUMENT',
    );
  }
  assert.equal(
    (
      await f.call('update', {
        ...update,
        mutation_key: crypto.randomUUID(),
        data: { habit: setCount(habit, day, 1) },
      })
    ).status,
    'ok',
  );
  assert.equal((await at(due + 2)).due, null);
});

test('note and folder stars survive retries, return metadata only and follow the current scope', async () => {
  const f = fixture();
  const note = await f.create('JournalEntry', 'Pinned', {
    date: '2026-12-18',
    body: 'private text',
    folder: 'Reading',
  });
  await f.create('JournalEntry', 'Other', { date: '2026-12-18', body: 'other' });
  const writes = [];
  const confirmed = [];
  const mutations = createFolderMutations({
    key: () => 'ui_' + crypto.randomUUID().replaceAll('-', ''),
    request: async (op, args) => {
      writes.push(args);
      const result = await f.call(op, args);
      if (writes.length === 1) throw Object.assign(new Error('Lost'), { code: 'NETWORK_UNKNOWN' });
      return result;
    },
    onConfirmed: (item) => confirmed.push(item),
    storage: null,
  });
  await mutations.start(
    'journal',
    'favorite_note',
    { id: note.id, expected_revision: note.revision, data: { favorite: true } },
    true,
  );
  assert.equal(mutations.getSnapshot().phase, 'unknown');
  await mutations.retry();
  assert.deepEqual(writes[0], writes[1]);
  assert.equal(confirmed[0].revision, note.revision + 1);
  await mutations.start('journal', 'create', { data: { folder: 'Reading', favorite: true } });
  const list = (kind) => f.call('list', { kind, full: true, favorites_only: true });
  const pins = await list('JournalEntry');
  assert.deepEqual(
    pins.items.map((r) => r.id),
    [note.id],
  );
  assert.equal(pins.items[0].data.body, undefined);
  assert.equal((await list('NoteFolder')).items[0].data.folder, 'Reading');
  assert.equal((await f.call('get', { id: note.id })).record.data.body, 'private text');
  await mutations.start(
    'journal',
    'favorite_folder',
    { id: confirmed[1].id, expected_revision: 1, data: { favorite: false } },
    true,
  );
  assert.equal((await list('NoteFolder')).items.length, 0);
  expectError(await list('Task'), 'INVALID_ARGUMENT');
  const lock = await f.call(
    'folder_lock',
    {
      action: 'set',
      note_scope: 'journal',
      path: 'Reading',
      proof: 'a'.repeat(64),
      salt: crypto.randomUUID(),
    },
    { headers: { 'x-lifeos-session': crypto.randomUUID() } },
  );
  assert.equal(lock.status, 'ok');
  assert.deepEqual((await list('JournalEntry')).items, []);
});

test('habit reminder clock handles midnight, a skipped hour and a repeated hour', () => {
  const timestamp = (iso) => Date.parse(iso) / 1000;
  function check(iso, time) {
    const reminder = { time, zone: 'Europe/Berlin' };
    const habit = { ...newHabit('2026-01-01'), reminder };
    return habitReminderWindow([habit, habit], timestamp(iso), { due: null, upcoming: null });
  }
  assert.equal(check('2026-02-01T23:02:00Z', '23:59').due, timestamp('2026-02-01T22:59:00Z'));
  assert.equal(check('2026-03-29T01:30:00Z', '02:30').due, null);
  assert.equal(check('2026-10-25T00:30:00Z', '02:30').due, timestamp('2026-10-25T00:30:00Z'));
  assert.equal(check('2026-10-25T01:30:00Z', '02:30').due, null);
});
