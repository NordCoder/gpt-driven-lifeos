import { isOpenTask } from './entities/task/status.mjs';

const greetings = {
  morning: [
    'Good morning, Dmitry',
    'A fresh start, Dmitry',
    'Morning, Dmitry',
    'Make today yours, Dmitry',
  ],
  afternoon: [
    'Good afternoon, Dmitry',
    'A little progress goes a long way, Dmitry',
    'Keep your momentum, Dmitry',
    'Hello, Dmitry',
  ],
  evening: [
    'Good evening, Dmitry',
    'A little space to breathe, Dmitry',
    'Evening, Dmitry',
    'A softer pace, Dmitry',
  ],
  night: [
    'Good night, Dmitry',
    'A quiet moment, Dmitry',
    'Hello, night owl',
    'Take it one step at a time, Dmitry',
  ],
};
export function greeting(now = new Date()) {
  const h = now.getHours(),
    period =
      h >= 5 && h < 12
        ? 'morning'
        : h < 17 && h >= 12
          ? 'afternoon'
          : h < 22 && h >= 17
            ? 'evening'
            : 'night';
  const options = greetings[period];
  return options[(now.getDate() + now.getMonth() * 3) % options.length];
}

export function overviewTasks(tasks, today, toLocalDate) {
  const open = tasks.filter(isOpenTask);
  const overdue = [],
    due = [];
  for (const task of open) {
    const deadline = task.data?.due_date;
    const scheduled = toLocalDate(task.data?.scheduled_at);
    if ((deadline && deadline < today) || (scheduled && scheduled < today)) {
      overdue.push(task);
      continue;
    }
    if (deadline === today || scheduled === today) due.push(task);
  }
  return { overdue, due };
}
