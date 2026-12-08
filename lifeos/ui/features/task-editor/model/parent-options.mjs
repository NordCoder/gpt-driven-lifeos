import { isOpenTask } from '../../../entities/task/status.mjs';

export function parentOptions(rows, taskId, scope, knownRows = []) {
  const byId = new Map();
  for (const row of [...knownRows, ...rows]) {
    const previous = byId.get(row.id);
    if (!previous || (row.revision || 0) >= (previous.revision || 0)) byId.set(row.id, row);
  }
  const same = (left, right) => (left || null) === (right || null);
  const valid = (row) => {
    if (
      row.kind !== 'Task' ||
      !isOpenTask(row) ||
      !same(row.area_id, scope.area_id) ||
      !same(row.project_id, scope.project_id) ||
      !same(row.data?.subject_id, scope.subject_id)
    )
      return false;
    const seen = new Set([taskId]);
    let cursor = row;
    while (cursor) {
      if (seen.has(cursor.id)) return false;
      seen.add(cursor.id);
      cursor = byId.get(cursor.data?.parent_id);
    }
    // A missing ancestor may simply be outside the bounded read. Core verifies it.
    return true;
  };
  return rows
    .filter((row) => valid(byId.get(row.id)))
    .map((row) => byId.get(row.id))
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

export function changedParentFields(initial, selectedParent) {
  if ((initial.parent_id || '') === (selectedParent || '')) return {};
  // A promoted root has no explicit rank until it is reordered in its own section.
  return { parent_id: selectedParent || null, position: null };
}
