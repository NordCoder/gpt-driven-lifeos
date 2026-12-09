import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheetDragOffset, shouldDismissSheet } from './ui/shared/ui/sheet-gesture.mjs';

test('a deliberate downward swipe dismisses a sheet, not a tap or sideways gesture', () => {
  assert.equal(shouldDismissSheet(0, 64), true);
  assert.equal(shouldDismissSheet(30, 95), true);
  assert.equal(shouldDismissSheet(-30, 95), true);
  assert.equal(shouldDismissSheet(0, 20), false);
  assert.equal(shouldDismissSheet(0, -100), false);
  assert.equal(shouldDismissSheet(110, 75), false);
  assert.equal(shouldDismissSheet(60, 75), false);
});

test('the drag offset follows downward travel without moving sideways or upwards', () => {
  assert.equal(sheetDragOffset(12, 45), 45);
  assert.equal(sheetDragOffset(0, -30), 0);
  assert.equal(sheetDragOffset(70, 20), 0);
});
