import { addDays, addMonths, weekday } from '../../../domain/time/calendar.mjs';

export function calendarKeyDay(event, day, weekStart = 1) {
  if (
    event.defaultPrevented ||
    event.nativeEvent?.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return null;
  switch (event.key) {
    case 'ArrowRight':
      return addDays(day, 1);
    case 'ArrowLeft':
      return addDays(day, -1);
    case 'ArrowDown':
      return addDays(day, 7);
    case 'ArrowUp':
      return addDays(day, -7);
    case 'Home':
      return addDays(day, -((weekday(day) - weekStart + 7) % 7));
    case 'End':
      return addDays(day, 6 - ((weekday(day) - weekStart + 7) % 7));
    case 'PageUp':
      return addMonths(day, -1);
    case 'PageDown':
      return addMonths(day, 1);
    default:
      return null;
  }
}
