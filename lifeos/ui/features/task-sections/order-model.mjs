import { buildTaskTree } from '../../entities/task/tree.mjs';

export const sectionRoots = (section) => buildTaskTree(section.rows).roots;
const legacy = (key) => key.startsWith('legacy:');

function belongs(task, section) {
  return (
    !task.data?.parent_id &&
    !task.data?.section &&
    (task.data?.section_id || null) === (section.record?.id || null)
  );
}

export function canOrderSection(section) {
  const tree = buildTaskTree(section.rows);
  return (
    !legacy(section.key) &&
    !tree.unrooted.length &&
    tree.roots.every((task) => belongs(task, section))
  );
}

export function canOrderRoot(task, section) {
  return Boolean(task && section && !legacy(section.key) && belongs(task, section));
}

// Use one revision-checked update when there is a gap. Otherwise assign
// spaced integer ranks to the destination roots. Other fields and children
// remain untouched. Rebalancing is explicitly a sequential operation.
export function planTaskOrder(groups, id, destination, before = null) {
  const target = groups.get(destination);
  if (!target || !canOrderSection(target)) return null;
  let source, task;
  for (const section of groups.values()) {
    const found = sectionRoots(section).find((row) => row.id === id);
    if (found) {
      source = section;
      task = found;
      break;
    }
  }
  if (!canOrderRoot(task, source) || before === id) return null;
  const roots = sectionRoots(target);
  const ordered = roots.filter((row) => row.id !== id);
  const index = before === null ? ordered.length : ordered.findIndex((row) => row.id === before);
  if (index < 0) return null;
  ordered.splice(index, 0, task);
  if (source.key === destination && ordered.every((row, i) => row.id === roots[i]?.id)) return [];
  const previous = ordered[index - 1];
  const next = ordered[index + 1];
  const valid = (row) => Number.isInteger(row.data?.position) && row.data.position >= 0;
  const others = ordered.filter((row) => row.id !== id);
  const positionsAreStrict = others.every(
    (row, i) => valid(row) && (i === 0 || others[i - 1].data.position < row.data.position),
  );
  const low = previous ? previous.data?.position : -1;
  const high = next ? next.data?.position : 1000001;
  const position = next ? Math.floor((low + high) / 2) : Math.min(1000000, low + 1024);
  const membership = { section_id: target.record?.id || null, section: null };
  if (positionsAreStrict && Number.isInteger(position) && low < position && position < high)
    return [{ record: task, data: { ...membership, position } }];
  const spacing = Math.max(1, Math.min(1024, Math.floor(1000000 / ordered.length)));
  return ordered
    .map((record, i) => ({
      record,
      data:
        record.id === id
          ? { ...membership, position: (i + 1) * spacing }
          : { position: (i + 1) * spacing },
    }))
    .filter(({ record, data }) =>
      Object.entries(data).some(([key, value]) => (record.data?.[key] ?? null) !== value),
    );
}

export function projectTaskOrder(records, projection) {
  if (!projection.size) return records;
  return records.map((record) => {
    const move = projection.get(record.id);
    return move && record.revision === move.revision
      ? { ...record, data: { ...record.data, ...move.data } }
      : record;
  });
}
