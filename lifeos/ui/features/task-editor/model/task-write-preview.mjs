import { taskScopeKind } from '../../../entities/task/query.mjs';

// Display projections never enter the record cache, search index, editor choices
// or mutation arguments. The receipt is the only source of a canonical ID.
export function taskWritePreview({ op, args, view }, tasks) {
  if (op === 'create') {
    return {
      view,
      id: 'pending:' + args.mutation_key,
      args,
      created: new Date().toISOString(),
      known: new Set(tasks.map((task) => task.id)),
    };
  }
  // Tree mutations can affect unloaded descendants. Wait for the atomic receipt.
  return op === 'update' ? { view, id: args.id, args } : null;
}

function belongsToView(view, args) {
  if (view.startsWith('project:')) return args.project_id === view.slice(8);
  if (view.startsWith('area:')) return args.area_id === view.slice(5);
  if (view.startsWith('subject:')) return args.data?.subject_id === view.slice(8);
  if (view === 'inbox') return taskScopeKind(args) === 'inbox';
  return ['tasks', 'today', 'week'].includes(view);
}

function previewTasks(tasks, preview) {
  const { args, id, created, known, view } = preview;
  if (!created) {
    return tasks.map((row) => {
      if (row.id !== id || row.revision !== args.expected_revision || row.archived_at) return row;
      const next = { ...row, data: { ...row.data, ...args.data } };
      for (const field of ['title', 'project_id', 'area_id']) {
        if (Object.hasOwn(args, field)) next[field] = args[field];
      }
      return next;
    });
  }
  if (!belongsToView(view, args)) return tasks;
  // A concurrent refresh may see the committed row before our receipt. In
  // doubt, hide the placeholder. Never bind a server ID by comparing titles.
  if (
    tasks.some(
      (row) => row.title === args.title && !known.has(row.id) && !row.id.startsWith('pending:'),
    )
  )
    return tasks;
  return [
    {
      id,
      kind: 'Task',
      title: args.title,
      data: args.data,
      project_id: args.project_id ?? null,
      area_id: args.area_id ?? null,
      created_at: created,
      updated_at: created,
      revision: 0,
      archived_at: null,
    },
    ...tasks,
  ];
}

export function previewWorkspace(workspace, previews) {
  let tasks = workspace.records.Task;
  if (!tasks || workspace.loadedView !== workspace.active || workspace.error) return workspace;
  for (const preview of previews) {
    if (preview?.view === workspace.active) tasks = previewTasks(tasks, preview);
  }
  return tasks === workspace.records.Task
    ? workspace
    : { ...workspace, records: { ...workspace.records, Task: tasks } };
}
