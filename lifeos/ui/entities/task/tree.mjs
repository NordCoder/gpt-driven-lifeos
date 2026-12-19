import { localDate } from '../../config.mjs';

// Overlapping results may contain an earlier revision after the newest one.
export function latestTasksById(rows) {
  const byId = new Map();
  for (const row of rows) {
    const previous = byId.get(row.id);
    if (!previous || (row.revision || 0) >= (previous.revision || 0)) byId.set(row.id, row);
  }
  return byId;
}

export function groupTasksBySection(tasks, sections) {
  const grouped = new Map([
    ['unsectioned', { key: 'unsectioned', title: 'Tasks', rows: [] }],
    ...sections.map((section) => [
      section.id,
      { key: section.id, title: section.title, record: section, rows: [] },
    ]),
  ]);
  const visibleById = latestTasksById(tasks);

  const rootsById = new Map();
  function visibleRoot(task) {
    const path = [];
    const indexes = new Map();
    let cursor = task;
    let root;
    while (cursor) {
      if (rootsById.has(cursor.id)) {
        root = rootsById.get(cursor.id);
        break;
      }
      if (indexes.has(cursor.id)) {
        // Imported cycles use a deterministic section representative, so
        // different section IDs cannot split a cycle into misleading roots.
        root = path
          .slice(indexes.get(cursor.id))
          .reduce((first, item) => (item.id.localeCompare(first.id) < 0 ? item : first));
        break;
      }
      indexes.set(cursor.id, path.length);
      path.push(cursor);
      root = cursor;
      cursor = visibleById.get(cursor.data?.parent_id);
    }
    for (const item of path) rootsById.set(item.id, root);
    return root;
  }

  for (const task of visibleById.values()) {
    const root = visibleRoot(task);
    const section = grouped.get(root.data?.section_id);
    const key =
      section?.key || (root.data?.section ? 'legacy:' + root.data.section : 'unsectioned');
    if (!grouped.has(key)) {
      grouped.set(key, {
        key,
        title: key === 'unsectioned' ? 'Tasks' : root.data.section,
        rows: [],
      });
    }
    grouped.get(key).rows.push(task);
  }
  return grouped;
}

export function compareTaskOrder(a, b) {
  return (a.data?.position ?? 1000001) - (b.data?.position ?? 1000001) || a.id.localeCompare(b.id);
}

const priorities = new Map([
  ['urgent', 0],
  ['high', 1],
  ['normal', 2],
  ['low', 3],
]);

function dateRank(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : Infinity;
}

// A display comparator never changes persistent positions or the parent tree.
export function taskSortComparator(mode) {
  if (mode === 'manual') return compareTaskOrder;
  return (a, b) => {
    let order = 0;
    if (mode === 'title') order = a.title.localeCompare(b.title);
    if (mode === 'priority')
      order = (priorities.get(a.data?.priority) ?? 2) - (priorities.get(b.data?.priority) ?? 2);
    if (mode === 'deadline') order = dateRank(a.data?.due_date) - dateRank(b.data?.due_date);
    if (mode === 'scheduled')
      order = dateRank(a.data?.scheduled_at) - dateRank(b.data?.scheduled_at);
    return order || compareTaskOrder(a, b);
  };
}

// Only a clock on this day belongs in the timed agenda. An all-day date can
// carry a noon timestamp, and a deadline can refer to work planned later.
export function orderDayTasks(rows, day) {
  const timed = [];
  const remaining = [];
  for (const row of rows) {
    if (row.data?.scheduled_has_time === true && localDate(row.data.scheduled_at) === day)
      timed.push(row);
    else remaining.push(row);
  }
  if (!timed.length) return rows;
  return timed.sort(taskSortComparator('scheduled')).concat(remaining);
}

/** Preserve visible orphan/cyclic tasks instead of silently dropping them. */
export function buildTaskTree(rows, compare = compareTaskOrder) {
  const byParent = new Map();
  const byId = latestTasksById(rows);
  for (const row of byId.values()) {
    const parent = byId.has(row.data?.parent_id) ? row.data.parent_id : null;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(row);
  }
  for (const siblings of byParent.values()) siblings.sort(compare);
  const roots = byParent.get(null) || [];
  // Set iteration visits newly added IDs too. With one parent per ID a
  // cycle cannot be reached from a root, so those rows stay in the fallback.
  const reachable = new Set(roots.map((row) => row.id));
  for (const id of reachable) {
    for (const child of byParent.get(id) || []) reachable.add(child.id);
  }
  const unrooted = [];
  if (reachable.size < byId.size) {
    for (const row of byId.values()) {
      if (!reachable.has(row.id)) unrooted.push(row);
    }
  }
  return { byParent, roots, unrooted };
}

export function childTaskDefaults(parent) {
  return {
    preserveScope: true,
    ...(parent.area_id ? { area_id: parent.area_id } : {}),
    ...(parent.project_id ? { project_id: parent.project_id } : {}),
    data: {
      parent_id: parent.id,
      ...(parent.data?.subject_id ? { subject_id: parent.data.subject_id } : {}),
      ...(parent.data?.section_id ? { section_id: parent.data.section_id } : {}),
      ...(parent.data?.section ? { section: parent.data.section } : {}),
    },
  };
}
