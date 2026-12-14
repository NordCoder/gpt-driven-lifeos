import { isOpenTask } from '../../entities/task/status.mjs';
import { matchesRecord, normalizeQuery, taskScopeKind } from '../../entities/task/query.mjs';

export function selectInbox(records = {}, query = '', partial = {}) {
  const tasks = (records.Task || []).filter(
    (task) => taskScopeKind(task) === 'inbox' && isOpenTask(task),
  );
  const visibleTasks = tasks.filter((record) => matchesRecord(record, query));
  const incomplete = Boolean(partial?.Task);
  const total = tasks.length;
  const visibleCount = visibleTasks.length;
  const empty =
    visibleCount > 0
      ? null
      : incomplete
        ? 'partial'
        : normalizeQuery(query) && total
          ? 'filtered'
          : 'clear';
  return { tasks: visibleTasks, total, visibleCount, incomplete, empty };
}
