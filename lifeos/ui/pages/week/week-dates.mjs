import { calendarBounds, localDate } from '../../config.mjs';

const fullDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'full' });

export function describeWeekDay(date, count) {
  return `${fullDay.format(date)} · ${count} ${count === 1 ? 'task' : 'tasks'}`;
}

export const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
export const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
export const dayKey = (value) => localDate(value);
export const moveDate = (date, days) => {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return localDate(next.toISOString());
};
export const scheduledAtNoon = (date) => new Date(`${date}T12:00:00`).toISOString();
export const taskDate = (task) => dayKey(task.data?.scheduled_at);
export const isPending = (pending, record) =>
  pending instanceof Set ? pending.has(record.id) : Boolean(pending?.[record.id]);

export function weekDates(offset = 0, bounds = calendarBounds()) {
  const first = moveDate(bounds.weekStart, offset * 7);
  return Array.from({ length: 7 }, (_, index) => {
    const key = moveDate(first, index);
    return { key, date: new Date(key + 'T12:00:00'), today: bounds.today };
  });
}
