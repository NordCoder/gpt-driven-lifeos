import { isOpenTask } from '../../../entities/task/status.mjs';

// Cache only within this snapshot. The first visit resolves the whole path,
// including a cycle or the edited task, without recursion on imported trees.
function ancestryCheck(byId, taskId) {
  const allowed = new Map([[taskId, false]]);
  return (id) => {
    const path = new Set();
    while (id && !allowed.has(id) && !path.has(id)) {
      path.add(id);
      id = byId.get(id)?.data?.parent_id;
    }
    // A missing ancestor may be outside the read scope. Core verifies it.
    const valid = !id || allowed.get(id) === true;
    for (const visited of path) allowed.set(visited, valid);
    return valid;
  };
}

const same = (left, right) => (left || null) === (right || null);

export function parentOptions(rows, taskId, scope, knownRows = []) {
  const byId = new Map();
  for (const row of [...knownRows, ...rows]) {
    const previous = byId.get(row.id);
    if (!previous || (row.revision || 0) >= (previous.revision || 0)) byId.set(row.id, row);
  }
  const eligiblePath = ancestryCheck(byId, taskId);
  const candidates = new Set(rows.map((row) => row.id));
  return [...candidates]
    .map((id) => byId.get(id))
    .filter(
      (row) =>
        row.kind === 'Task' &&
        isOpenTask(row) &&
        same(row.area_id, scope.area_id) &&
        same(row.project_id, scope.project_id) &&
        same(row.data?.subject_id, scope.subject_id) &&
        eligiblePath(row.id),
    )
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

export function changedParentFields(initial, selectedParent) {
  if ((initial.parent_id || '') === (selectedParent || '')) return {};
  // A promoted root has no explicit rank until it is reordered in its own section.
  return { parent_id: selectedParent || null, position: null };
}
