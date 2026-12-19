import { useEffect, useState } from 'react';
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
    result: snapshot?.source === source && snapshot.attempt === attempt ? snapshot : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
