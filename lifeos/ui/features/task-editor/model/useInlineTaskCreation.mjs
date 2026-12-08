import { useRef, useState } from 'react';
import { api, isUnknownOutcome, mutationKey } from '../../../shared/api/client.mjs';
import { clearTaskDraft } from './draft-store.mjs';
import { inlineCreateRequest } from './inline-create.mjs';
import { isTaskDone } from '../../../entities/task/status.mjs';

// Drafts and the immutable retry request belong to the app, not the current route.
export function useInlineTaskCreation({ active, resolve, applyRecords, refresh, onNotice }) {
  const [drafts, setDrafts] = useState(() => new Map());
  const [pending, setPending] = useState(null);
  const journal = useRef(null);
  const generation = useRef(0);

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
        generation: ++generation.current,
      });
    });
  }

  function openEdit(key, record) {
    if (!record || record.archived_at || journal.current) return;
    setDrafts((previous) => {
      if (previous.has(key)) return previous;
      return new Map(previous).set(key, {
        record,
        defaults: {},
        view: active,
        generation: ++generation.current,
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
      const result = await api(operation.op, operation.args);
      journal.current = null;
      setPending(null);
      clearTaskDraft(operation.draft.record, operation.draft.defaults);
      change(
        operation.key,
        operation.keepAdding && !operation.draft.record
          ? { ...operation.draft, error: '', generation: ++generation.current }
          : null,
      );
      const changed = result.records || [result.record];
      applyRecords(changed, operation.view);
      onNotice(operation.draft.record ? 'Changes saved' : 'Task added', 1800);
      void refresh({ background: true });
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        journal.current = { ...operation, phase: 'unknown' };
        setPending(journal.current);
        onNotice('Task change not confirmed. Retry the original request.');
      } else {
        journal.current = null;
        setPending(null);
        change(operation.key, {
          ...operation.draft,
          error: caught.code || 'Could not add task',
        });
        onNotice(caught.code || 'Could not save task');
        if (caught.code === 'REVISION_CONFLICT') void refresh({ background: true });
      }
    }
  }

  function submit(key, values) {
    if (journal.current) return;
    const draft = drafts.get(key);
    if (!draft) return;
    if (
      ['done', 'completed'].includes(String(values.data?.status || '').toLowerCase()) &&
      !isTaskDone(draft.record || {})
    ) {
      change(key, { ...draft, error: 'Complete the task using its circle.' });
      return;
    }
    const record = draft.record;
    const args = record
      ? {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: mutationKey(),
          title: values.title,
          data: values.data,
          project_id: values.project_id,
          area_id: values.area_id,
        }
      : inlineCreateRequest(values.title, { ...draft.defaults, ...values });
    if (!args || !values.title.trim()) return;
    void send({
      key,
      args,
      op: record ? (values.moveTree ? 'move_tree' : 'update') : 'create',
      view: draft.view,
      draft,
      keepAdding: values.keepAdding === true,
    });
  }

  function retry() {
    if (journal.current?.phase === 'unknown') void send(journal.current);
  }

  return { active, drafts, pending, open, openEdit, change, clear, submit, retry };
}
