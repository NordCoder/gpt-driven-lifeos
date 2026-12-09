import { useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/api/client.mjs';
import { mergeTaskSources, missingTaskSources, readTaskSources } from './task-sources.mjs';

const EMPTY_CATALOG = Object.freeze({});

// Supplement (not replace) the confirmed navigation catalog. A source may be
// absent from a cached or capped catalog even when its task is already visible.
export function useTaskSourceCatalog(tasks, catalog = EMPTY_CATALOG, ready = true) {
  const key = JSON.stringify(missingTaskSources(tasks, catalog));
  const [resolved, setResolved] = useState([]);
  useEffect(() => {
    if (!ready) return;
    let current = true;
    const references = JSON.parse(key);
    if (!references.length) {
      setResolved((previous) => (previous.length ? [] : previous));
      return;
    }
    void readTaskSources(references, api, () => current).then((records) => {
      if (current) setResolved(records);
    });
    return () => {
      current = false;
    };
    // A confirmed new catalog snapshot also retries previously missing links.
  }, [key, catalog, ready]);
  return useMemo(() => mergeTaskSources(catalog, resolved), [catalog, resolved]);
}
