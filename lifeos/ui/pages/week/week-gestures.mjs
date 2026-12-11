// Only a deliberate horizontal touch gesture changes the week. The strip
// keeps native vertical scrolling and never interprets taps as swipes.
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
