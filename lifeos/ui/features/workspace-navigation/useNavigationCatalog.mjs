import { useCallback, useEffect, useRef, useState } from 'react';
import { readAll } from '../../shared/api/pagination.mjs';

const kinds = ['Area', 'Goal', 'Project', 'WorkspacePage', 'Collection'];

export function useNavigationCatalog(active) {
  const [records, setRecords] = useState({});
  const [partial, setPartial] = useState(false);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const results = await Promise.all(kinds.map((kind) => readAll({ kind })));
      if (generation.current !== current) return;
      setRecords(Object.fromEntries(kinds.map((kind, index) => [kind, results[index].items])));
      setPartial(results.some((result) => result.partial));
      setError(false);
    } catch {
      if (generation.current === current) setError(true);
    }
  }, []);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      invalidate();
      window.removeEventListener('focus', onFocus);
    };
  }, [active, refresh, invalidate]);
  return { records, partial, error, refresh };
}
