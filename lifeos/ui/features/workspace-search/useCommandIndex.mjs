import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/client.mjs';
import {
  categoryKinds,
  createCommandList,
  loadCommandIndex,
  loadRecentRecords,
} from './command-model.mjs';

// A mounted palette always has a remote index, initially with no confirmed
// notes. A missing index is reserved for standalone, in-memory command lookup.
const pendingIndex = { records: {}, partial: [], failed: [] };

export function useCommandIndex(dialog, recent, category) {
  const session = useRef(null);
  const [recentLookup, setRecentLookup] = useState(null);
  const [denied, setDenied] = useState(false);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // A category change can reuse work. Closing the dialog or losing access
  // must cancel the whole session, including its current pages and recents.
  useEffect(() => {
    if (denied) return;
    const controller = new AbortController();
    const { signal } = controller;
    const request = (op, args) => api(op, args, { signal });
    const list = createCommandList(() => dialog.current?.open, request);
    session.current = { list, request, signal };
    return () => {
      session.current = null;
      controller.abort();
    };
  }, [dialog, denied]);

  useEffect(() => {
    if (!recent.length || denied) return;
    let active = true;
    void loadRecentRecords(recent, session.current.request).then(
      (records) => {
        if (active) setRecentLookup(records);
      },
      () => {
        if (active) setDenied(true);
      },
    );
    return () => {
      active = false;
    };
  }, [recent, dialog, denied]);

  useEffect(() => {
    if (!category || denied) return;
    const { list, signal } = session.current;
    let active = true;
    void loadCommandIndex(list, () => active, categoryKinds(category)).then(
      (index) => {
        if (active) setResult({ category, attempt, index });
      },
      () => {
        if (!signal.aborted && dialog.current?.open) setDenied(true);
      },
    );
    return () => {
      active = false;
    };
  }, [category, denied, attempt, dialog]);

  const index = result && result.category === category ? result.index : null;
  const loading = category
    ? !index || result.attempt !== attempt
    : recent.length > 0 && !recentLookup;
  return {
    index: index ?? pendingIndex,
    recentLookup,
    denied,
    loading: !denied && loading,
    retry: () => setAttempt((n) => n + 1),
    getRecord: async (id) => (await session.current.request('get', { id })).record,
  };
}
