// A deliberate downward gesture, not a tap, horizontal swipe or upward scroll.
export function shouldDismissSheet(dx, dy) {
  return dy >= 64 && dy > Math.abs(dx) * 1.4;
}

export function sheetDragOffset(dx, dy) {
  return dy > 0 && dy > Math.abs(dx) ? dy : 0;
}
