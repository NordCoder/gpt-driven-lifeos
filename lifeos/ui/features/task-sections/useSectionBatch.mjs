import { useRef, useState } from 'react';
import { api } from '../../shared/api/client.mjs';
import { createSectionBatchJournal } from './section-batch.mjs';

export function useSectionBatch({ refresh, invalidateViews, onNotice }) {
  const [snapshot, publish] = useState(null);
  const callbacks = useRef({ refresh, invalidateViews, onNotice });
  callbacks.current = { refresh, invalidateViews, onNotice };
  const journal = useRef(null);
  if (!journal.current) {
    journal.current = createSectionBatchJournal({
      send: api,
      publish,
      refresh: async () => {
        callbacks.current.invalidateViews();
        await callbacks.current.refresh({ background: true });
      },
      onNotice: (...args) => callbacks.current.onNotice(...args),
    });
  }
  return {
    pending: Boolean(snapshot),
    change: journal.current.change,
    retries:
      snapshot?.phase === 'unknown'
        ? new Map([['section-batch', { title: snapshot.title, run: journal.current.retry }]])
        : new Map(),
  };
}
