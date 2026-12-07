import { taskLabels } from '../../entities/task/presentation.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';

export const openTask = (task) =>
  !task.archived_at && !isTaskDone(task) && task.data?.status !== 'cancelled';

export function filterTasks(tasks, { mode = 'all', label = '', project = '', today }) {
  return tasks.filter((task) => {
    if (!openTask(task)) return false;
    const data = task.data || {};
    if (label && !taskLabels(data.labels).includes(label)) return false;
    if (project === 'inbox' ? task.project_id : project && task.project_id !== project)
      return false;
    if (mode === 'overdue') return Boolean(data.due_date && data.due_date < today);
    if (mode === 'undated') return !data.due_date && !data.scheduled_at;
    if (mode === 'waiting') return data.status?.toLowerCase() === 'waiting';
    if (mode === 'quick') return data.estimate_minutes != null && data.estimate_minutes <= 15;
    return true;
  });
}
