import { localDate } from '../../config.mjs';
import { taskLabels, taskPriority } from '../../entities/task/presentation.mjs';
import { isOpenTask, isTaskCancelled } from '../../entities/task/status.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';

export const openTask = isOpenTask;

export function filterTasks(
  tasks,
  { mode = 'all', label = '', project = '', status = '', priority = '', query = '', today },
) {
  return tasks.filter((task) => {
    if (!openTask(task) && !(status === 'cancelled' && !task.archived_at && isTaskCancelled(task)))
      return false;
    if (!matchesRecord(task, query)) return false;
    const data = task.data || {};
    if (label && !taskLabels(data.labels).includes(label)) return false;
    if (project === 'inbox' ? task.project_id : project && task.project_id !== project)
      return false;
    if (status && String(data.status || 'todo').toLowerCase() !== status) return false;
    if (priority && taskPriority(data.priority) !== priority) return false;
    if (mode === 'today') return data.due_date === today || localDate(data.scheduled_at) === today;
    if (mode === 'scheduled') return Boolean(data.scheduled_at);
    if (mode === 'deadline') return Boolean(data.due_date);
    if (mode === 'overdue') return Boolean(data.due_date && data.due_date < today);
    if (mode === 'undated') return !data.due_date && !data.scheduled_at;
    if (mode === 'waiting') return data.status?.toLowerCase() === 'waiting';
    if (mode === 'quick') return data.estimate_minutes != null && data.estimate_minutes <= 15;
    return true;
  });
}
