import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTaskInput, resolveTaskInput } from './ui/entities/task/intent/one-off.mjs';
import { addMonths, civilDay, makeClock, wallInstants } from './ui/entities/task/intent/calendar.mjs';

const fixture = JSON.parse(readFileSync(new URL('../docs/development/smart-quick-add-cases.json', import.meta.url), 'utf8'));

for (const item of fixture.cases.filter(({ phase }) => phase === 'C1')) {
  test(item.id + ': ' + item.input, () => {
    const parsed = parseTaskInput(item.input, item.reference || fixture.reference);
    const actual = resolveTaskInput(parsed, item);
    for (const [key, expected] of Object.entries(item.expected)) {
      if (key === 'diagnostic') {
        if (expected === 'literal') assert.deepEqual(parsed.candidates, []);
        else assert.ok(actual.diagnostics.some(({ code }) => code === expected), JSON.stringify(actual));
      } else {
        assert.deepEqual(actual[key], expected, key);
      }
    }
    for (const span of parsed.candidates)
      assert.equal(item.input.slice(span.start, span.end), span.text);
  });
}

test('civil arithmetic handles leap years and month ends without normalization', () => {
  assert.equal(civilDay(2027, 2, 29), null);
  assert.equal(civilDay(2028, 2, 29), '2028-02-29');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
});

test('same explicit reference yields same result regardless of host timezone', () => {
  const reference = { now: '2026-12-09T23:30:00Z', zone: 'Europe/Tallinn' };
  const actual = resolveTaskInput(parseTaskInput('Call tomorrow', reference));
  assert.deepEqual(actual.schedule, { day: '2026-12-11', time: null });
});

test('DST gaps and folds are identified by local-time round trip', () => {
  const clock = makeClock(fixture.reference);
  assert.deepEqual(wallInstants('2027-03-28', '03:30', clock), []);
  assert.equal(wallInstants('2027-10-31', '03:30', clock).length, 2);
});

test('unimplemented recurrence is never consumed as a one-off date', () => {
  const text = 'Проверять почту каждый понедельник в 9:00';
  const actual = resolveTaskInput(parseTaskInput(text, fixture.reference));
  assert.equal(actual.title, text);
  assert.equal(actual.schedule, null);
  assert.deepEqual(actual.consumedSpans, []);
  assert.equal(actual.diagnostics[0].code, 'unsupported');
});

test('manual clear preserves the conflicting title phrase', () => {
  const text = 'Call tomorrow';
  const actual = resolveTaskInput(parseTaskInput(text, fixture.reference), { manual: { schedule: null } });
  assert.equal(actual.title, text);
  assert.equal(actual.schedule, null);
  assert.equal(actual.diagnostics[0].code, 'manual_conflict');
});
