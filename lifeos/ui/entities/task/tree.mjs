export function groupTasksBySection(tasks, sections) {
  const grouped = new Map([
    ['unsectioned', { key: 'unsectioned', title: 'Tasks', rows: [] }],
    ...sections.map((section) => [
      section.id,
      { key: section.id, title: section.title, record: section, rows: [] },
    ]),
  ]);
  const visibleById = new Map(tasks.map((task) => [task.id, task]));

  for (const task of tasks) {
    let root = task;
    const seen = new Set([task.id]);
    while (
      root.data?.parent_id &&
      visibleById.has(root.data.parent_id) &&
      !seen.has(root.data.parent_id)
    ) {
      root = visibleById.get(root.data.parent_id);
      seen.add(root.id);
    }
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

/** Preserve visible orphan/cyclic tasks instead of silently dropping them. */
export function buildTaskTree(rows) {
  const byParent = new Map();
  const ids = new Set(rows.map((row) => row.id));
  for (const row of rows) {
    const parent = ids.has(row.data?.parent_id) ? row.data.parent_id : null;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(row);
  }
  const reachable = new Set();
  function walk(id) {
    if (reachable.has(id)) return;
    reachable.add(id);
    for (const child of byParent.get(id) || []) walk(child.id);
  }
  for (const siblings of byParent.values()) siblings.sort(compareTaskOrder);
  const roots = byParent.get(null) || [];
  for (const row of roots) walk(row.id);
  return { byParent, roots, unrooted: rows.filter((row) => !reachable.has(row.id)) };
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
