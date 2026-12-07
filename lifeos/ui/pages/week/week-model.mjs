import { taskDate } from './week-dates.mjs';

export const UNSCHEDULED = 'unscheduled';

export function projectWeekTasks(tasks, moves) {
  return tasks.map((task) => {
    const move = moves?.get(task.id);
    // Never override a newer authoritative revision.
    if (!move || task.revision !== move.revision) return task;
    return { ...task, data: { ...task.data, scheduled_at: move.scheduledAt } };
  });
}

export function groupWeekTasks(tasks, keys) {
  const grouped = new Map(keys.map((key) => [key, []]));
  const unscheduled = [];
  const otherDates = [];
  for (const task of tasks) {
    const day = taskDate(task);
    if (!day) unscheduled.push(task);
    else if (grouped.has(day)) grouped.get(day).push(task);
    else otherDates.push(task);
  }
  return { grouped, unscheduled, otherDates };
}

export function filterUnscheduled(tasks, project) {
  return tasks.filter((task) =>
    project === 'inbox' ? !task.project_id : !project || task.project_id === project,
  );
}
