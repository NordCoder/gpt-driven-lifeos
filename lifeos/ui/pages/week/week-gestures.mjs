export {
  panAxis as weekSwipeAxis,
  samplePan as sampleWeekDrag,
} from '../../shared/ui/page-pan.mjs';

export function weekSwipeProgress(dx, width) {
  return Math.max(-100, Math.min(100, (dx / Math.max(1, width)) * 100));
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

// Before the large title collapses the strip is lower than its pinned
// position. Measure the height it will cover at the destination.
export function weekDayInset(toolbarHeight, stripHeight) {
  return Math.max(0, toolbarHeight + stripHeight) + 8;
}

export function scrollWeekDay(day, documentRef = document) {
  const section = documentRef.getElementById('week-day-' + day);
  if (!section) return;
  const header = documentRef.querySelector('.header.week-header');
  const strip = documentRef.querySelector('.week-day-jump');
  const inset = weekDayInset(
    header?.getBoundingClientRect().height ?? 0,
    strip?.getBoundingClientRect().height ?? 0,
  );
  const margin = section.style.getPropertyValue('scroll-margin-top');
  const priority = section.style.getPropertyPriority('scroll-margin-top');
  section.style.setProperty('scroll-margin-top', inset + 'px');
  section.scrollIntoView({ block: 'start', behavior: 'instant' });
  if (margin) section.style.setProperty('scroll-margin-top', margin, priority);
  else section.style.removeProperty('scroll-margin-top');
}
