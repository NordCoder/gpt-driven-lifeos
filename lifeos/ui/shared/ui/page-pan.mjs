// Wait out a small diagonal wobble instead of giving the first noisy sample
// permanent ownership. Deliberate vertical motion belongs to native scroll.
export function panAxis(dx, dy) {
  const x = Math.abs(dx),
    y = Math.abs(dy);
  if (x >= 9 && (x > y * 1.5 || (x >= 24 && x > y * 1.1))) return 'horizontal';
  if (y >= 18 && (y > x * 1.35 || (y >= 32 && y >= x))) return 'vertical';
  return null;
}

// Keep a short velocity history. A pause before release must expire a flick.
export function samplePan(samples, x, time) {
  while (samples.length && time - samples[0].time > 90) samples.shift();
  samples.push({ x, time });
  const elapsed = time - samples[0].time;
  return elapsed >= 12 ? (x - samples[0].x) / elapsed : 0;
}

export function swipeProgress(dx, width) {
  return Math.max(-100, Math.min(100, (dx / Math.max(1, width)) * 100));
}

// Once locked, vertical drift cannot cancel a deliberate horizontal drag.
// Project a short distance ahead so a reversal can brake the current slide.
export function releaseSwipe(dx, width, velocity) {
  const threshold = Math.min(88, Math.max(48, width * 0.18));
  const projection = Math.max(-72, Math.min(72, velocity * 100));
  if (Math.abs(dx) < 28) return 0;
  if (Math.sign(dx) * (dx + projection) < threshold) return 0;
  return dx < 0 ? 1 : -1;
}

// A quick pointerup with no intervening move still needs an axis check.
export function singleSwipeDirection(dx, dy) {
  if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
