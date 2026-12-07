import { isOpenTask, isTaskDone } from '../../entities/task/status.mjs';

export function projectMetrics(tasks, manualProgress, partial = false) {
  const active = tasks.filter((task) => !task.archived_at);
  const open = active.filter(isOpenTask).length;
  const done = active.filter(isTaskDone).length;
  const cancelled = active.length - open - done;
  const manual = typeof manualProgress === 'number' && Number.isFinite(manualProgress);
  const progress = manual
    ? Math.max(0, Math.min(100, manualProgress))
    : partial
      ? null
      : open + done
        ? Math.round((done / (open + done)) * 100)
        : 0;
  return { open, done, cancelled, progress, manual };
}
