import { isOpenTask } from '../../entities/task/status.mjs';

// Traverse loaded descendants without mutating authoritative records. The Core
// still determines the complete tree, including records outside the current view.
export function loadedTaskBranch(root, records) {
  const children = new Map();
  for (const row of records) {
    const parent = row.data?.parent_id;
    if (!parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(row);
  }
  const seen = new Set();
  const targets = [];
  const stack = [root];
  while (stack.length) {
    const row = stack.pop();
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    targets.push(row);
    const branch = children.get(row.id);
    if (branch) {
      // Push in reverse to preserve the original depth-first order.
      for (let i = branch.length - 1; i >= 0; i--) stack.push(branch[i]);
    }
  }
  return targets;
}

// A move may change the section of a completed or cancelled child. Only
// completion excludes terminal descendants from the pending action.
export function completionTargets(root, records) {
  return loadedTaskBranch(root, records).filter((row) => row.id === root.id || isOpenTask(row));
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

export function visiblePhases(records, exits) {
  const result = new Map();
  if (!exits.size) return result;
  for (const row of records) {
    const exit = exits.get(row.id);
    if (exit && exit.revision === row.revision) result.set(row.id, exit.animation);
  }
  return result;
}
