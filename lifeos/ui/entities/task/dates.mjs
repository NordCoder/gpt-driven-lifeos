import { localDate as dateKey } from '../../config.mjs';

export const taskDay = (task, days) =>
  [task.data.scheduled_at, task.data.due_date].map(dateKey).find((key) => days.includes(key));

const DAY_MS = 86400000;
const noonDate = (value) => {
  if (!value) return null;
  const date = new Date(value + 'T12:00:00');
  return Number.isNaN(date.getTime()) ? null : date;
};
const daysFromToday = (value, now = new Date()) => {
  const date = noonDate(value);
  if (!date) return null;
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  return Math.round((date - today) / DAY_MS);
};
export const dueTone = (value, now) => {
  const days = daysFromToday(value, now);
  if (days === null) return 'none';
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days <= 7) return 'soon';
  return 'far';
};
export const dueLabel = (value, now) => {
  if (!value) return 'No due date';
  const date = noonDate(value);
  if (!date) return value;
  const days = daysFromToday(value, now);
  if (days === -1) return 'Yesterday';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days >= 2 && days <= 7) return date.toLocaleDateString('en-US', { weekday: 'long' });
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== (now || new Date()).getFullYear() ? { year: 'numeric' } : {}),
  });
};
