import { isOpenTask } from '../../entities/task/status.mjs';

// Traverse loaded descendants without mutating authoritative records. The Core
// still determines the complete tree, including records outside the current view.
export function completionTargets(root, records) {
  const children = new Map();
  for (const row of records) {
    const parent = row.data?.parent_id;
    if (!parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(row);
  }
  const seen = new Set();
  const targets = [];
  const visit = (row) => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    if (row.id === root.id || isOpenTask(row)) targets.push(row);
    for (const child of children.get(row.id) || []) visit(child);
  };
  visit(root);
  return targets;
}

export function visibleWorkspace(workspace, exits) {
  if (!exits.size) return workspace;
  const visible = (row) => {
    const exit = exits.get(row.id);
    return !exit || exit.phase !== 'hidden' || exit.revision !== row.revision;
  };
  return {
    ...workspace,
    records: {
      ...workspace.records,
      ...(workspace.records.Task ? { Task: workspace.records.Task.filter(visible) } : {}),
    },
    dashboard: workspace.dashboard
      ? {
          ...workspace.dashboard,
          blocks: workspace.dashboard.blocks.map(({ block, result }) => ({
            block,
            result: { ...result, items: result.items.filter(visible) },
          })),
        }
      : workspace.dashboard,
  };
}

export function visiblePhases(records, exits, phases) {
  const result = new Map();
  for (const row of records) {
    if (exits.get(row.id)?.revision === row.revision && phases.has(row.id))
      result.set(row.id, phases.get(row.id));
  }
  return result;
}
