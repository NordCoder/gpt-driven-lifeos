import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  intentReference,
  remapRejectedSpans,
  resolveTemporalDraft,
} from './ui/features/task-editor/model/temporal-draft.mjs';

const reference = intentReference(new Date('2026-12-09T10:00:00Z'), 'Europe/Tallinn');
const draft = (title, overrides = {}) => resolveTemporalDraft({ title, reference, ...overrides });

test('smart draft maps planned day/time and independent deadline to API-ready fields', () => {
  const result = draft('Позвонить в пятницу в 16:30 {18 декабря}');
  assert.equal(result.title, 'Позвонить');
  assert.equal(result.scheduledAt, '2026-12-11T14:30:00.000Z');
  assert.equal(result.hasTime, true);
  assert.equal(result.dueDate, '2026-12-18');
  assert.equal(result.applied.length, 2);
});

test('date-only input uses local noon and never creates a deadline', () => {
  const result = draft('Call tomorrow');
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
  assert.equal(result.hasTime, false);
  assert.equal(result.dueDate, '');
});

test('existing title edits remain literal, retaining exact date fields', () => {
  const initial = { scheduled_at: '2027-01-03T08:12:34.567Z', scheduled_has_time: true, due_date: '2027-01-07', repeat: 'weekly' };
  const result = draft('Call tomorrow every day', { enabled: false, initial });
  assert.equal(result.title, 'Call tomorrow every day');
  assert.equal(result.scheduledAt, initial.scheduled_at);
  assert.equal(result.dueDate, initial.due_date);
  assert.equal(result.repeat, initial.repeat);
  assert.deepEqual(result.candidates, []);
});

test('explicit clear and manual schedule win without swallowing title words', () => {
  const initial = { scheduled_at: '2026-12-09T10:00:00Z', scheduled_has_time: false, due_date: '2026-12-20' };
  const result = draft('Call tomorrow', { initial, manualSchedule: { at: '', hasTime: false } });
  assert.equal(result.title, 'Call tomorrow');
  assert.equal(result.scheduledAt, '');
  assert.equal(result.dueDate, initial.due_date);
  assert.equal(result.diagnostics[0].code, 'manual_conflict');
  const cleared = draft('Call no date', { initial });
  assert.equal(cleared.title, 'Call');
  assert.equal(cleared.scheduledAt, '');
  assert.equal(cleared.dueDate, initial.due_date);
});

test('date override and deletion of recognized phrase restore inherited schedule', () => {
  const initial = { scheduled_at: '2026-12-09T10:00:00Z', scheduled_has_time: false };
  assert.equal(draft('Call Friday', { initial }).scheduledAt, '2026-12-11T10:00:00.000Z');
  assert.equal(draft('Call', { initial }).scheduledAt, initial.scheduled_at);
});

test('manual deadline preserves conflicting phrase while accepting separate schedule', () => {
  const result = draft('Call tomorrow {18 декабря}', { manualDueDate: '2026-12-20' });
  assert.equal(result.title, 'Call {18 декабря}');
  assert.equal(result.dueDate, '2026-12-20');
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
});

test('rejected recognition survives surrounding edits but not changes to the phrase', () => {
  const input = 'Call tomorrow';
  const span = draft(input).candidates[0];
  const next = 'Please ' + input;
  const rejectedSpans = remapRejectedSpans(input, next, [span]);
  assert.equal(rejectedSpans[0].start, span.start + 7);
  const result = draft(next, { rejectedSpans });
  assert.equal(result.title, next);
  assert.equal(result.scheduledAt, '');
  assert.deepEqual(remapRejectedSpans(next, 'Please Call Friday', rejectedSpans), []);
});

test('supported legacy recurrence remains usable, unsupported compound clause stays literal', () => {
  const daily = draft('Почта каждый день');
  assert.equal(daily.title, 'Почта');
  assert.equal(daily.repeat, 'каждый день');
  const raw = 'Почта каждый понедельник и четверг';
  const compound = draft(raw);
  assert.equal(compound.title, raw);
  assert.equal(compound.repeat, '');
  assert.equal(compound.scheduledAt, '');
  assert.equal(compound.diagnostics[0].code, 'unsupported');
});

test('manually replaced recurrence does not delete the conflicting old phrase', () => {
  const result = draft('Почта каждый день', { manualRepeat: 'weekly' });
  assert.equal(result.title, 'Почта каждый день');
  assert.equal(result.repeat, 'weekly');
});

test('empty cleaned title is not submittable and can be kept as literal', () => {
  const result = draft('завтра');
  assert.equal(result.submitAllowed, false);
  const literal = draft('завтра', { rejectedSpans: result.candidates });
  assert.equal(literal.title, 'завтра');
  assert.equal(literal.submitAllowed, true);
});

test('date-only and timed DST edge cases do not delete unusable expressions', () => {
  const result = draft('Call 2027-03-28 03:30', {
    reference: intentReference(new Date('2027-03-27T10:00:00Z'), 'Europe/Tallinn'),
  });
  assert.equal(result.title, 'Call 2027-03-28 03:30');
  assert.equal(result.scheduledAt, '');
  assert.equal(result.diagnostics[0].code, 'nonexistent_wall_time');
  const skippedDay = draft('Call 2011-12-30', {
    reference: intentReference(new Date('2011-12-29T10:00:00Z'), 'Pacific/Apia'),
  });
  assert.equal(skippedDay.title, 'Call 2011-12-30');
  assert.equal(skippedDay.scheduledAt, '');
  assert.equal(skippedDay.diagnostics[0].code, 'nonexistent_wall_time');
});
