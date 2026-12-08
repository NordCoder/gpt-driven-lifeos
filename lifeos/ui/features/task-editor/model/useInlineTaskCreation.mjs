import { useRef, useState } from 'react';
import { api, isUnknownOutcome } from '../../../shared/api/client.mjs';
import { clearTaskDraft } from './draft-store.mjs';
import { inlineCreateRequest } from './inline-create.mjs';

// Drafts and the immutable retry request belong to the app, not the current route.
export function useInlineTaskCreation({ active, resolve, applyRecords, refresh, onNotice }) {
  const [drafts, setDrafts] = useState(() => new Map());
  const [pending, setPending] = useState(null);
  const journal = useRef(null);

  function change(key, value) {
    setDrafts((previous) => {
      const next = new Map(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  }

  function open(key, defaults) {
    setDrafts((previous) => {
      if (previous.has(key)) return previous;
      return new Map(previous).set(key, {
        defaults: { ...resolve(defaults), inlineScope: key },
        view: active,
      });
    });
  }

  function clear(key) {
    if (journal.current?.key !== key) change(key, null);
  }

  async function send(operation) {
    if (journal.current?.phase === 'saving') return;
    journal.current = { ...operation, phase: 'saving' };
    setPending(journal.current);
    try {
      const result = await api('create', operation.args);
      journal.current = null;
      setPending(null);
      clearTaskDraft(null, operation.draft.defaults);
      change(operation.key, null);
      applyRecords([result.record], operation.view);
      onNotice('Task added', 1800);
      void refresh({ background: true });
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        journal.current = { ...operation, phase: 'unknown' };
        setPending(journal.current);
        onNotice('Task creation not confirmed. Retry the original request.');
      } else {
        journal.current = null;
        setPending(null);
        change(operation.key, {
          ...operation.draft,
          error: caught.code || 'Could not add task',
        });
        onNotice(caught.code || 'Could not add task');
      }
    }
  }

  function submit(key, values) {
    if (journal.current) return;
    const draft = drafts.get(key);
    if (!draft) return;
    if (['done', 'completed'].includes(String(values.data?.status || '').toLowerCase())) {
      change(key, { ...draft, error: 'Complete the task using its circle.' });
      return;
    }
    const args = inlineCreateRequest(values.title, { ...draft.defaults, ...values });
    if (!args) return;
    void send({ key, args, view: draft.view, draft });
  }

  function retry() {
    if (journal.current?.phase === 'unknown') void send(journal.current);
  }

  return { active, drafts, pending, open, change, clear, submit, retry };
}
