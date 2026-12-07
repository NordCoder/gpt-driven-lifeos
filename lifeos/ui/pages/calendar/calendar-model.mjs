import { localDate } from '../../config.mjs';
import { isOpenTask } from '../../entities/task/status.mjs';

export const calendarLayers = [
  ['events', 'Events'],
  ['deadlines', 'Deadlines'],
  ['scheduled', 'Scheduled'],
];

export function calendarEntries(records, layers) {
  const byDay = new Map();
  const add = (day, type, record, time = null) => {
    if (!day) return;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ day, type, record, time, key: type + ':' + record.id });
  };
  if (layers.events) {
    for (const record of records.Event || []) {
      if (!record.archived_at)
        add(localDate(record.data?.start), 'events', record, record.data?.start);
    }
  }
  for (const record of records.Task || []) {
    if (!isOpenTask(record)) continue;
    if (layers.deadlines) add(record.data?.due_date, 'deadlines', record);
    if (layers.scheduled)
      add(localDate(record.data?.scheduled_at), 'scheduled', record, record.data?.scheduled_at);
  }
  for (const entries of byDay.values()) {
    entries.sort(
      (a, b) =>
        (a.time ? Date.parse(a.time) : Infinity) - (b.time ? Date.parse(b.time) : Infinity) ||
        a.record.title.localeCompare(b.record.title) ||
        a.type.localeCompare(b.type),
    );
  }
  return byDay;
}
