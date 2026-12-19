import { useEffect, useMemo, useState } from 'react';
import { taskSubjectCollections } from './task-scope.mjs';
import { readAll } from '../../../shared/api/pagination.mjs';

// Each open picker owns its read. The caller memoizes the source by scope.
// Retain a selected label when the picker closes, never across a scope change.
export function useTaskChoices(source, open = true) {
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!source || !open) return;
    const controller = new AbortController();
    const { signal } = controller;
    readAll(source, { signal }).then(
      (result) => {
        if (!signal.aborted) setSnapshot({ source, attempt, ...result });
      },
      () => {
        if (!signal.aborted) setSnapshot({ source, attempt, items: [], error: true });
      },
    );
    return () => controller.abort();
  }, [source, open, attempt]);
  return {
    result:
      snapshot && snapshot.source === source && snapshot.attempt === attempt ? snapshot : null,
    retry: () => setAttempt((value) => value + 1),
  };
}

// Keep the selected subject label after the destination menu closes. Scope
// changes invalidate the old rows before any new request can finish.
export function useTaskSubjectChoices(catalog, areaId, open) {
  const [choice, setTable] = useState('');
  const tables = useMemo(
    () =>
      areaId ? taskSubjectCollections(catalog).filter((table) => table.area_id === areaId) : [],
    [catalog, areaId],
  );
  const table =
    tables.length === 1 ? tables[0].id : tables.find((row) => row.id === choice)?.id || '';
  const source = useMemo(
    () => (table ? { kind: 'CollectionRecord', collection_id: table } : null),
    [table],
  );
  const { result, retry } = useTaskChoices(source, open);
  return { tables, table, setTable, result, retry };
}
