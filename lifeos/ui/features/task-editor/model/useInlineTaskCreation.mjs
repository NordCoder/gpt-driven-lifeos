import { useRef, useState } from 'react';
import { api, isUnknownOutcome, mutationKey } from '../../../shared/api/client.mjs';
import { taskWritePreview } from './task-write-preview.mjs';
import { clearTaskDraft } from './draft-store.mjs';
import { inlineCreateRequest } from './inline-create.mjs';
import { isTaskDone } from '../../../entities/task/status.mjs';

// Drafts and the immutable retry request belong to the app, not the current route.
export function useInlineTaskCreation({
  active,
  tasks = [],
  resolve,
  applyRecords,
  refresh,
  onNotice,
}) {
  const [drafts, setDrafts] = useState(() => new Map());
  const [modalPreview, setModalPreview] = useState(null);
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
    if (journal.current?.key === key) return;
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
    const operation = journal.current;
    if (operation?.key === key) {
      if (operation.phase !== 'saving' || !operation.nextDraft) return;
      journal.current = { ...operation, nextDraft: null };
      setPending(journal.current);
      return;
    }
    change(key, drafts.get(key)?.nextDraft || null);
  }

  async function send(operation) {
    if (journal.current?.phase === 'saving') return;
    journal.current = { ...operation, phase: 'saving' };
    setPending(journal.current);
    try {
      const result = await api(operation.op, operation.args);
      const next = journal.current.nextDraft;
      journal.current = null;
      setPending(null);
      clearTaskDraft(operation.draft.record, operation.draft.defaults);
      change(operation.key, next);
      const changed = result.records || [result.record];
      applyRecords(changed, operation.view);
      onNotice(operation.draft.record ? 'Changes saved' : 'Task added', 1800);
      void refresh({ background: true });
    } catch (caught) {
      const nextDraft = journal.current?.nextDraft;
      if (isUnknownOutcome(caught)) {
        journal.current = { ...operation, nextDraft, phase: 'unknown' };
        setPending(journal.current);
        onNotice('Task change not confirmed. Retry the original request.');
      } else {
        journal.current = null;
        setPending(null);
        change(operation.key, {
          ...operation.draft,
          nextDraft,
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
    // Give Enter a fresh composer immediately. It can accept text while
    // the journal serializes submissions. Separate draft keys preserve both
    // inputs if we need to bring back the original form for retry.
    let nextDraft = draft.nextDraft;
    if (!record && values.keepAdding && !nextDraft) {
      const nextGeneration = ++generation.current;
      nextDraft = {
        defaults: { ...draft.defaults, inlineScope: key + ':next:' + nextGeneration },
        generation: nextGeneration,
        view: draft.view,
      };
    }
    const operation = {
      key,
      args,
      op: record ? (values.moveTree ? 'move_tree' : 'update') : 'create',
      view: draft.view,
      draft,
      nextDraft,
    };
    void send({ ...operation, preview: taskWritePreview(operation, tasks) });
  }

  function retry() {
    if (journal.current?.phase === 'unknown') void send(journal.current);
  }

  const inlinePreview = pending?.phase === 'saving' ? pending.preview : null;
  // Keep the original draft in the journal for rollback and exact replay.
  // A pending edit is represented by its projected, read-only task row.
  let visibleDrafts = drafts;
  if (inlinePreview && (pending.draft.record || pending.nextDraft)) {
    visibleDrafts = new Map(drafts);
    if (pending.nextDraft) visibleDrafts.set(pending.key, pending.nextDraft);
    else visibleDrafts.delete(pending.key);
  }

  return {
    active,
    drafts: visibleDrafts,
    pending,
    open,
    openEdit,
    change,
    clear,
    submit,
    retry,
    setModalPreview,
    previews: [inlinePreview, modalPreview].filter(Boolean),
  };
}
