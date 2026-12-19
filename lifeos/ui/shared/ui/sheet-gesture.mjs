// Once the grip has followed a deliberate pull, lateral drift is harmless.
// The current vertical distance still lets the user reverse the gesture.
export function locksSheetDrag(dx, dy) {
  return dy >= 10 && dy > Math.abs(dx) * 1.4;
}

export function shouldDismissSheet(dx, dy, locked = false) {
  return dy >= 64 && (locked || locksSheetDrag(dx, dy));
}

export function sheetDragOffset(dx, dy, locked = false) {
  return dy > 0 && (locked || dy > Math.abs(dx)) ? dy : 0;
}
