import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newHabit, changeSchedule, setCount, habitDay } from './domain/habit.mjs';
import { fixture, expectError } from './test-fixture.mjs';

test('habit day uses civil dates, effective schedules and reversible counts', () => {
  const original = setCount(newHabit('2028-02-28'), '2028-02-29', 1);
  const next = changeSchedule(original, '2028-03-01', { target: 3, days: 4 });
  assert.equal(habitDay(next, '2028-02-29').done, true);
  assert.equal(habitDay(next, '2028-02-27').planned, false);
  assert.equal(habitDay(next, '2028-03-02').planned, false);
  const logged = setCount(next, '2028-03-01', 2);
  assert.deepEqual(habitDay(logged, '2028-03-01'), {
    count: 2,
    done: false,
    planned: true,
    target: 3,
  });
  assert.deepEqual(setCount(logged, '2028-03-01', 0), next);
  assert.equal(changeSchedule(next, '2028-03-01', { target: 2 }).rules.length, 2);
});
test('habit logs share Routine revision, idempotency, archive and validation', async () => {
  const f = fixture();
  const habit = newHabit('2028-02-01');
  const row = await f.create('Routine', 'Read', { habit });
  const input = {
    id: row.id,
    expected_revision: row.revision,
    mutation_key: f.mutation(),
    data: { habit: setCount(habit, '2028-02-29', 1) },
  };
  const saved = await f.call('update', input);
  assert.equal(saved.status, 'ok');
  assert.equal((await f.call('update', input)).replayed, true);
  expectError(
    await f.call('update', { ...input, mutation_key: f.mutation() }),
    'REVISION_CONFLICT',
  );
  for (const bad of [
    { ...habit, months: { '2028-02': Array(30).fill(1) } },
    { ...habit, rules: [] },
    changeSchedule(habit, '2028-02-01', { days: 128 }),
    changeSchedule(habit, '2028-02-01', { target: 0 }),
  ]) {
    expectError(
      await f.call('create', {
        kind: 'Routine',
        title: 'bad',
        data: { habit: bad },
        mutation_key: f.mutation(),
      }),
      'INVALID_ARGUMENT',
    );
  }
  const archived = await f.call('archive', {
    id: row.id,
    expected_revision: saved.record.revision,
    mutation_key: f.mutation(),
  });
  assert.equal(archived.status, 'ok');
  assert.deepEqual(archived.record.data.habit, input.data.habit);
});
