import { isOpenTask } from '../../entities/task/status.mjs';
import { matchesRecord, normalizeQuery } from '../../entities/task/query.mjs';

export function selectInbox(records = {}, query = '', partial = {}) {
  const tasks = (records.Task || []).filter((task) => !task.project_id && isOpenTask(task));
  const captures = (records.Capture || []).filter(
    (record) =>
      !record.archived_at && String(record.data?.status || '').toLowerCase() !== 'processed',
  );
  const visibleTasks = tasks.filter((record) => matchesRecord(record, query));
  const visibleCaptures = captures.filter((record) => matchesRecord(record, query));
  const incomplete = Boolean(partial?.Task || partial?.Capture);
  const total = tasks.length + captures.length;
  const visibleCount = visibleTasks.length + visibleCaptures.length;
  const empty =
    visibleCount > 0
      ? null
      : incomplete
        ? 'partial'
        : normalizeQuery(query) && total
          ? 'filtered'
          : 'clear';
  return { tasks: visibleTasks, captures: visibleCaptures, total, visibleCount, incomplete, empty };
}
