import { isOpenTask } from '../../entities/task/status.mjs';
import { statusText } from '../../entities/record/presentation.mjs';
import { TASK_SORT_OPTIONS } from './sort-options.mjs';

const defaults = Object.freeze({ sort: 'manual', status: 'all' });

export function taskViewPreferences(byProject, projectId) {
  return byProject.get(projectId) || defaults;
}

export function updateTaskViewPreferences(byProject, projectId, patch) {
  if (!projectId) return byProject;
  const previous = taskViewPreferences(byProject, projectId);
  const next = {
    sort: TASK_SORT_OPTIONS.some((option) => option.value === patch.sort)
      ? patch.sort
      : previous.sort,
    status: typeof patch.status === 'string' && patch.status ? patch.status : previous.status,
  };
  if (next.sort === previous.sort && next.status === previous.status) return byProject;
  return new Map(byProject).set(projectId, next);
}

export function taskStatusOptions(records, selected = 'all') {
  const values = [
    ...new Set(
      records
        .filter(isOpenTask)
        .map((row) => row.data?.status)
        .filter(Boolean),
    ),
  ];
  return [
    { value: 'all', label: 'All statuses' },
    ...(selected !== 'all' && !values.includes(selected)
      ? [{ value: selected, label: statusText(selected) + ' (no loaded tasks)' }]
      : []),
    ...values.map((value) => ({ value, label: statusText(value) })),
  ];
}
