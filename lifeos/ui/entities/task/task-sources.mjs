// Source lookups are bounded to the tasks already loaded in the current view.
const kinds = ['Project', 'Area'];

export function missingTaskSources(tasks, catalog = {}) {
  const known = new Set(
    kinds.flatMap((kind) => (catalog[kind] || []).map(({ id }) => kind + ':' + id)),
  );
  const missing = new Map();
  for (const task of tasks) {
    const kind = task.project_id ? 'Project' : task.area_id ? 'Area' : null;
    const id = task.project_id || task.area_id;
    if (!kind || !id) continue;
    const key = kind + ':' + id;
    if (!known.has(key)) missing.set(key, { kind, id });
  }
  return [...missing.values()].sort(
    (a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind),
  );
}

export async function readTaskSources(references, request, isCurrent = () => true) {
  const records = [];
  let cursor = 0;
  const worker = async () => {
    while (isCurrent() && cursor < references.length) {
      const { id, kind } = references[cursor++];
      try {
        const { record } = await request('get', { id });
        if (isCurrent() && record?.id === id && record.kind === kind) records.push(record);
      } catch {
        // An unavailable source must not hide the task. The next catalog refresh
        // may recover it; never guess a title or a different relation.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, references.length) }, worker));
  return records;
}

export function mergeTaskSources(catalog, records) {
  const result = { ...catalog };
  for (const kind of kinds) {
    const byId = new Map((catalog[kind] || []).map((record) => [record.id, record]));
    for (const record of records) {
      if (record.kind !== kind || byId.has(record.id)) continue;
      byId.set(record.id, record);
    }
    result[kind] = [...byId.values()];
  }
  return result;
}
