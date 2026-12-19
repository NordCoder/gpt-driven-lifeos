import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locksSheetDrag, sheetDragOffset, shouldDismissSheet } from './ui/shared/ui/sheet-gesture.mjs';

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

test('a captured pull follows vertical travel through drift and can still be reversed', () => {
  assert.equal(locksSheetDrag(3, 5), false);
  assert.equal(locksSheetDrag(52, 59), false);
  const locked = locksSheetDrag(4, 16);
  assert.equal(locked, true);
  assert.equal(sheetDragOffset(126, 46, locked), 46);
  assert.equal(shouldDismissSheet(126, 46, locked), false);
  assert.equal(shouldDismissSheet(126, 82, locked), true);
  assert.equal(shouldDismissSheet(126, 18, locked), false);
  assert.equal(sheetDragOffset(11, -9, locked), 0);
});
