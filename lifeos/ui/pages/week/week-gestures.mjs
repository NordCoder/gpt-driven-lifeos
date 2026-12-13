export function weekSwipeAxis(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return null;
  if (Math.abs(dx) > Math.abs(dy) * 1.5) return 'horizontal';
  if (Math.abs(dy) >= Math.abs(dx)) return 'vertical';
  return null;
}

export function weekSwipeProgress(dx, width) {
  return Math.max(-100, Math.min(100, (dx / Math.max(1, width)) * 100));
}

// Keep a short velocity history. A pause before release must expire a flick.
export function sampleWeekDrag(samples, x, time) {
  while (samples.length && time - samples[0].time > 90) samples.shift();
  samples.push({ x, time });
  const elapsed = time - samples[0].time;
  return elapsed >= 12 ? (x - samples[0].x) / elapsed : 0;
}

// Once locked, vertical drift cannot cancel a deliberate horizontal drag.
// Project a short distance ahead so a reversal can brake the current slide.
export function releaseWeekDrag(dx, width, velocity) {
  const threshold = Math.min(88, Math.max(48, width * 0.18));
  const projection = Math.max(-72, Math.min(72, velocity * 100));
  if (Math.abs(dx) < 28) return 0;
  if (Math.sign(dx) * (dx + projection) < threshold) return 0;
  return dx < 0 ? 1 : -1;
}

// A quick pointerup with no intervening move still needs an axis check.
export function weekSwipeDirection(dx, dy) {
  if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export function scrollWeekDay(day, documentRef = document) {
  const section = documentRef.getElementById('week-day-' + day);
  if (!section) return;
  const header = documentRef.querySelector('.header.week-header');
  const strip = documentRef.querySelector('.week-day-jump');
  const top = Math.max(
    header?.getBoundingClientRect().bottom || 0,
    strip?.getBoundingClientRect().bottom || 0,
  );
  // scrollIntoView handles the actual scrolling ancestor (including mobile
  // main-scroll); measure the sticky obstruction rather than hardcoding it.
  const margin = section.style.getPropertyValue('scroll-margin-top');
  const priority = section.style.getPropertyPriority('scroll-margin-top');
  section.style.setProperty('scroll-margin-top', Math.max(0, top + 8) + 'px');
  section.scrollIntoView({ block: 'start', behavior: 'instant' });
  if (margin) section.style.setProperty('scroll-margin-top', margin, priority);
  else section.style.removeProperty('scroll-margin-top');
}
