import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../shared/api/client.mjs';
import { readAll } from '../../../shared/api/pagination.mjs';

async function readContext(id, signal) {
  const { items } = await readAll({ kind: 'Task', task_context_id: id }, { signal });
  const task = items.find((row) => row.id === id && row.kind === 'Task');
  if (task) return { task, items };
  // An archive in another tab removes the whole context. Confirm the archived
  // revision before disabling edits, rather than treating a failed list as empty.
  const { record } = await api('get', { id }, { signal });
  if (record?.id !== id || record.kind !== 'Task' || !record.archived_at)
    throw new Error('Task context changed');
  return { task: record, items: [] };
}

function relatedTasks(rows, id, parentId) {
  const related = new Map();
  for (const row of rows) {
    if (row.id === id || (row.id !== parentId && row.data?.parent_id !== id)) continue;
    const prior = related.get(row.id);
    if (!prior || row.revision >= prior.revision) related.set(row.id, row);
  }
  const children = [...related.values()]
    .filter((row) => row.data?.parent_id === id && !row.archived_at)
    .sort(
      (a, b) =>
        (a.data?.position ?? Infinity) - (b.data?.position ?? Infinity) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    );
  return { parent: related.get(parentId), children };
}

// The view is keyed by task ID. Never let a late response replace a sibling
// selected in the same inspector or the revision underneath an open editor.
export function useTaskContext({ record, knownRows, activeWrites, editingField, onRecord }) {
  const { id } = record;
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const rows = snapshot?.items ?? knownRows;
  const parentId = record.data?.parent_id;
  const related = useMemo(() => relatedTasks(rows, id, parentId), [rows, id, parentId]);
  // Read once after the affected write settles. A read at the start of the
  // write can only race the receipt and replace the list under the pointer.
  const changing =
    activeWrites.size > 0 &&
    (activeWrites.has(id) ||
      activeWrites.has(parentId) ||
      related.children.some((child) => activeWrites.has(child.id)));

  useEffect(() => {
    if (editingField || changing) return;
    const controller = new AbortController();
    const { signal } = controller;
    setSnapshot(null);
    readContext(id, signal).then(
      ({ task, items }) => {
        if (signal.aborted) return;
        onRecord((prior) => (prior.id === id && prior.revision <= task.revision ? task : prior));
        setSnapshot({ items });
      },
      (error) => {
        if (!signal.aborted) setSnapshot({ error: true, unavailable: error?.code === 'NOT_FOUND' });
      },
    );
    return () => controller.abort();
  }, [id, changing, attempt, onRecord, editingField]);

  return {
    ...related,
    loading: !snapshot,
    error: Boolean(snapshot?.error),
    unavailable: Boolean(snapshot?.unavailable),
    retry: () => setAttempt((value) => value + 1),
  };
}
