import { orderDayTasks } from '../../entities/task/tree.mjs';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { matchesRecord, matchesTaskProject } from '../../entities/task/query.mjs';
import { taskDate } from './week-dates.mjs';

export const UNSCHEDULED = 'unscheduled';

export function projectWeekTasks(tasks, moves) {
  return tasks.map((task) => {
    const move = moves?.get(task.id);
    // Never override a newer authoritative revision.
    if (!move || task.revision !== move.revision) return task;
    return {
      ...task,
      data: {
        ...task.data,
        scheduled_at: move.scheduledAt,
        ...(move.scheduledAt ? {} : { scheduled_has_time: false }),
      },
    };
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
  for (const [day, rows] of grouped) grouped.set(day, orderDayTasks(rows, day));
  return { grouped, unscheduled, otherDates };
}

export function filterUnscheduled(tasks, project, query = '') {
  return tasks.filter((task) => matchesTaskProject(task, project) && matchesRecord(task, query));
}

export function groupUnscheduled(tasks, projects, areas = []) {
  const names = new Map(projects.map((record) => [record.id, record.title]));
  const groups = new Map();
  for (const task of tasks) {
    const key = task.project_id || task.area_id || task.data?.subject_id || 'inbox';
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        title: task.project_id
          ? names.get(key) || 'Unavailable project'
          : taskDestination(task, { Area: areas }).label,
        tasks: [],
      });
    }
    groups.get(key).tasks.push(task);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(b.key === 'inbox') - Number(a.key === 'inbox') ||
      a.title.localeCompare(b.title) ||
      a.key.localeCompare(b.key),
  );
}

export function selectedUnscheduled(tasks, selected, moves, pending) {
  return tasks.filter(
    (task) => selected.has(task.id) && !moves?.has(task.id) && !pending?.has?.(task.id),
  );
}
