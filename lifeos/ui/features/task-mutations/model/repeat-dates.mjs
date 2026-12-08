import { localDate } from '../../../config.mjs';
import { scheduleAtDay } from '../../../shared/lib/planning-dates.mjs';

// Repeat cadence is anchored to the deadline, otherwise the planned day.
// Move both dates by the same number of calendar days, retaining local clock time.
export function repeatDates(data, next) {
  const planned = localDate(data.scheduled_at);
  const anchor = data.due_date || planned;
  const delta = anchor ? (Date.parse(next) - Date.parse(anchor)) / 86400000 : 0;
  let scheduled = null;
  if (planned) {
    const day = new Date(Date.parse(planned) + delta * 86400000).toISOString().slice(0, 10);
    scheduled = scheduleAtDay(day, data.scheduled_at);
  }
  return {
    due_date: data.due_date || !planned ? next : null,
    scheduled_at: scheduled,
    scheduled_has_time: Boolean(scheduled && data.scheduled_has_time === true),
  };
}
