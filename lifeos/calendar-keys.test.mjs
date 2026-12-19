import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarKeyDay } from './ui/shared/ui/calendar-keys.mjs';

test('date navigation follows the configured week and calendar month boundaries', () => {
  const move = (key, day, start) => calendarKeyDay({ key }, day, start);
  assert.equal(move('Home', '2027-01-03'), '2026-12-28');
  assert.equal(move('Home', '2027-01-03', 7), '2027-01-03');
  assert.equal(move('End', '2026-12-31', 7), '2027-01-02');
  assert.equal(move('End', '2026-12-31'), '2027-01-03');
  assert.equal(move('PageDown', '2028-01-31'), '2028-02-29');
  assert.equal(move('PageUp', '2027-03-31'), '2027-02-28');
  assert.equal(move('ArrowDown', '2026-12-29'), '2027-01-05');
  assert.equal(move('ArrowUp', '2027-01-01'), '2026-12-25');
  assert.equal(move('ArrowLeft', '2026-03-01'), '2026-02-28');
  assert.equal(move('ArrowRight', '2026-12-31'), '2027-01-01');
});

test('date navigation leaves native activation, modifiers and composition alone', () => {
  for (const props of [
    { key: 'Tab' }, { key: 'Enter' }, { key: ' ' }, { key: 'Escape' },
    { ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true },
    { defaultPrevented: true }, { nativeEvent: { isComposing: true } },
  ]) assert.equal(calendarKeyDay({ key: 'ArrowDown', ...props }, '2026-12-31'), null);
});
