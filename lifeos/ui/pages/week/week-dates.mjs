import { localDate } from '../../config.mjs';

export const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
export const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
export const dayKey = (value) => localDate(value);
export const moveDate = (date, days) => {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return localDate(next.toISOString());
};
export const scheduledAtNoon = (date) => new Date(`${date}T12:00:00`).toISOString();
export const taskDate = (task) => dayKey(task.data?.scheduled_at) || dayKey(task.data?.due_date);
export const isPending = (pending, record) =>
  pending instanceof Set ? pending.has(record.id) : Boolean(pending?.[record.id]);
