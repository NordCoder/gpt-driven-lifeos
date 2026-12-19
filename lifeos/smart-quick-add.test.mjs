import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { literalRanges, parseTaskInput, resolveTaskInput } from './ui/entities/task/intent/one-off.mjs';
import { addMonths, civilDay, makeClock, wallInstants } from './ui/entities/task/intent/calendar.mjs';

const fixture = JSON.parse(readFileSync(new URL('../docs/development/smart-quick-add-cases.json', import.meta.url), 'utf8'));

for (const item of fixture.cases.filter(({ phase }) => ['C1', 'C2'].includes(phase))) {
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

test('protected runs keep UTF-16 offsets after a long paste, an escape and adjacent literals', () => {
  const word = 'Длинно'.repeat(1000);
  const title =
    word + ' 🗓️ \\word.завтра+1@почта.рф 1.2.3"p1"https://host/today tomorrow «unfinished';
  const ranges = literalRanges(title);
  assert.deepEqual(ranges.map(({ start, end }) => title.slice(start, end)), [
    '\\word',
    '.завтра+1@почта.рф',
    '1.2.3',
    '"p1"',
    'https://host/today',
    '«unfinished',
  ]);
  const { candidates } = parseTaskInput(title, fixture.reference);
  assert.deepEqual(candidates.map(({ start, end }) => title.slice(start, end)), ['tomorrow']);
});

test('tag and literal overlaps stay protected when a deadline skips several ranges', () => {
  const input =
    '#tomorrow@example.org {«today» @today} "today #today" https://t.co/#today %tomorrow friday';
  const { candidates } = parseTaskInput(input, fixture.reference);
  assert.deepEqual(candidates.map(({ text }) => text), ['friday']);
});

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

test('unsupported seconds and reversed time ranges stay intact', () => {
  for (const input of ['Call tomorrow 12:30:45', 'Call tomorrow 09:00-08:30']) {
    const actual = resolveTaskInput(parseTaskInput(input, fixture.reference));
    assert.equal(actual.title, input);
    assert.deepEqual(actual.consumedSpans, []);
    assert.ok(['unsupported', 'invalid'].includes(actual.diagnostics[0].code));
  }
});

test('one rejected occurrence does not reject another identical phrase', () => {
  const input = 'Review Friday, then Friday';
  const parsed = parseTaskInput(input, fixture.reference);
  assert.equal(parsed.candidates.length, 2);
  const actual = resolveTaskInput(parsed, { rejectedSpans: [parsed.candidates[0]] });
  assert.equal(actual.title, 'Review Friday, then');
  assert.deepEqual(actual.schedule, { day: '2026-12-11', time: null });
});

test('ambiguous wall-clock time is explicit, relative time retains its actual instant', () => {
  const reference = { now: '2027-10-31T02:30:00+03:00', zone: 'Europe/Tallinn' };
  const fold = resolveTaskInput(parseTaskInput('Call today 03:30', reference));
  assert.equal(fold.diagnostics[0].code, 'ambiguous_wall_time');
  const relative = resolveTaskInput(parseTaskInput('Call in 2 hours', reference));
  assert.equal(relative.scheduleInstant, '2027-10-31T01:30:00.000Z');
  assert.deepEqual(relative.schedule, { day: '2027-10-31', time: '03:30' });
});

test('reference strings without an offset are rejected instead of using host time', () => {
  assert.throws(() => makeClock({ now: '2026-12-09T12:00:00', zone: 'Europe/Tallinn' }));
});

test('deferred calendar clauses cannot be partially consumed as another date', () => {
  for (const raw of [
    'Call last Friday',
    'Сдать отчёт за 2 недели до неизвестной даты',
    'Сдать отчёт через 4 дня после 31 февраля 2027',
    'Встреча в третью пятницу',
    'Call 2 hours before tomorrow',
    'Проверять почту через день',
  ]) {
    const actual = resolveTaskInput(parseTaskInput(raw, fixture.reference));
    assert.equal(actual.title, raw);
    assert.deepEqual(actual.consumedSpans, []);
    assert.ok(actual.diagnostics.some(({ code }) => code === 'unsupported'));
  }
});

test('unfinished quotes stay literal and unambiguous 24-hour times work without minutes', () => {
  const raw = 'Посмотреть фильм "Пятница';
  assert.deepEqual(parseTaskInput(raw, fixture.reference).candidates, []);
  const actual = resolveTaskInput(parseTaskInput('Встреча пятница в 19', fixture.reference));
  assert.equal(actual.title, 'Встреча');
  assert.deepEqual(actual.schedule, { day: '2026-12-11', time: '19:00' });
});

test('extended calendar rules resolve explicit years, month boundaries and ordinal weekdays', () => {
  for (const [raw, day] of [
    ['Call end of February 2028', '2028-02-29'],
    ['Call last Friday of January 2027', '2027-01-29'],
    ['Call first Monday of next month', '2027-01-04'],
    ['Сдать отчёт в конце следующего месяца', '2027-01-31'],
    ['Call 2 weeks before 2027-01-07', '2026-12-24'],
    ['Call 1 month after 2027-01-31', '2027-02-28'],
    ['Call 2 days after yesterday', '2026-12-10'],
    ['Call Halloween', '2027-10-31'],
  ]) {
    const actual = resolveTaskInput(parseTaskInput(raw, fixture.reference));
    assert.deepEqual(actual.schedule, { day, time: null }, raw);
    assert.ok(actual.title === 'Call' || actual.title === 'Сдать отчёт', raw);
  }
});

test('impossible ordinal month date and nested offsets are not partially interpreted', () => {
  for (const raw of [
    'Call fifth Monday of February 2027',
    'Call 2 days after 3 days before 2027-01-01',
    'Call 2 months after 2027-02-31',
  ]) {
    const actual = resolveTaskInput(parseTaskInput(raw, fixture.reference));
    assert.equal(actual.title, raw);
    assert.equal(actual.schedule, null);
    assert.deepEqual(actual.consumedSpans, []);
  }
});

test('extended dates combine with times and independent deadlines', () => {
  const raw = 'Call first Monday of January 2027 at 17:00 {end of January 2027}';
  const actual = resolveTaskInput(parseTaskInput(raw, fixture.reference));
  assert.equal(actual.title, 'Call');
  assert.deepEqual(actual.schedule, { day: '2027-01-04', time: '17:00' });
  assert.equal(actual.deadline, '2027-01-31');
});

test('relative named month and later-this-week roll forward only when appropriate', () => {
  const reference = { ...fixture.reference, now: '2027-01-30T12:00:00+02:00' };
  const parse = (raw) => resolveTaskInput(parseTaskInput('Call ' + raw, reference)).schedule;
  assert.equal(parse('middle of January').day, '2028-01-15');
  assert.equal(parse('middle of January 2027').day, '2027-01-15');
  assert.equal(parse('end of this month').day, '2027-01-31');
  assert.equal(parse('later this week').day, '2027-02-05');
});

test('quoted, embedded and unfinished extended phrases do not consume unrelated dates', () => {
  for (const raw of ['Read "end of January"', 'Read somedayish', 'Read halloweenish']) {
    assert.deepEqual(parseTaskInput(raw, fixture.reference).candidates, []);
  }
});

test('ranges are atomic schedule plus duration and use the exact source span', () => {
  for (const raw of ['Call tomorrow 09:00-10:30','Call завтра с 09:00 до 10:30','Call tomorrow from 09:00 to 10:30']) {
    const parsed=parseTaskInput(raw,fixture.reference);
    const actual=resolveTaskInput(parsed);
    assert.equal(actual.title,'Call');
    assert.deepEqual(actual.schedule,{day:'2026-12-10',time:'09:00'});
    assert.equal(actual.estimate_minutes,90);
    assert.equal(parsed.candidates.length,1);
    assert.equal(resolveTaskInput(parsed,{rejectedSpans:parsed.candidates}).title,raw);
  }
});

test('DST gaps and folds at either endpoint reject the complete range', () => {
  for(const raw of ['Call 2027-03-28 02:30-03:30','Call 2027-10-31 02:30-03:30']){
    const actual=resolveTaskInput(parseTaskInput(raw,fixture.reference));
    assert.equal(actual.title,raw);
    assert.equal(actual.schedule,null);
    assert.equal(actual.estimate_minutes,undefined);
  }
});
