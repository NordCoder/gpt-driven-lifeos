import { isOpenTask } from '../../../entities/task/status.mjs';
import { isCalendarDay } from './calendar-model.mjs';

// A read-only projection of the editor's existing task snapshot. Deadlines
// are civil dates; scheduled instants are converted using the picker clock.
// Counts are other open loaded tasks, never a promise of complete workload.
export function calendarTaskCounts(records, kind, clock, excludeId) {
  const counts = new Map();
  const seen = new Set();
  for (const record of records || []) {
    if (!record?.id || record.id === excludeId || seen.has(record.id) || !isOpenTask(record))
      continue;
    seen.add(record.id);
    let day = record.data?.due_date;
    if (kind === 'schedule') {
      const instant = new Date(record.data?.scheduled_at || NaN);
      day = Number.isFinite(+instant) ? clock.local(instant).day : null;
    }
    if (isCalendarDay(day)) counts.set(day, (counts.get(day) || 0) + 1);
  }
  return counts;
}
