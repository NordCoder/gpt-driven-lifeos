export {
  swipeProgress as weekSwipeProgress,
  releaseSwipe as releaseWeekDrag,
  singleSwipeDirection as weekSwipeDirection,
  panAxis as weekSwipeAxis,
  samplePan as sampleWeekDrag,
} from '../../shared/ui/page-pan.mjs';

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
