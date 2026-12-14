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
