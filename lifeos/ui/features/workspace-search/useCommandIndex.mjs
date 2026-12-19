import { useEffect, useState } from 'react';
import {
  categoryKinds,
  createCommandList,
  loadCommandIndex,
  loadRecentRecords,
} from './command-model.mjs';

export function useCommandIndex(dialog, recent, category) {
  const [list] = useState(() => createCommandList(() => dialog.current?.open));
  const [recentLookup, setRecentLookup] = useState(null);
  const [denied, setDenied] = useState(false);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!recent.length) return;
    let active = true;
    void loadRecentRecords(recent).then(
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
  }, [recent]);

  useEffect(() => {
    if (!category || denied) return;
    let active = true;
    void loadCommandIndex(list, () => active, categoryKinds(category)).then(
      (index) => {
        if (active) setResult({ category, attempt, index });
      },
      () => {
        if (dialog.current?.open) setDenied(true);
      },
    );
    return () => {
      active = false;
    };
  }, [category, denied, list, attempt, dialog]);

  const index = result?.category === category ? result.index : null;
  const loading = category
    ? !index || result.attempt !== attempt
    : recent.length > 0 && !recentLookup;
  return {
    index,
    recentLookup,
    denied,
    loading: !denied && loading,
    retry: () => setAttempt((n) => n + 1),
  };
}
