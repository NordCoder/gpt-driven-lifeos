import React, { useContext, useRef, useState } from 'react';
import TaskEditor, { clearTaskDraft } from './TaskEditor.jsx';
import { api, mutationKey, isUnknownOutcome } from '../../shared/api/client.mjs';
import { inlineCreateRequest } from './model/inline-create.mjs';
import { ArchiveContext, PendingContext } from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';

export function TaskEditorBridge({
  editor,
  records,
  sections,
  projects,
  catalog,
  onClose,
  onSaved,
  onRefresh,
}) {
  const archive = useContext(ArchiveContext);
  const taskPending = useContext(PendingContext).has(editor.record?.id);
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [uncertain, setUncertain] = useState(false);
  const pending = useRef(null);
  const inFlight = useRef(false);
  const send = async (request) => {
    if (!request || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await api(request.op, request.args);
      pending.current = null;
      setUncertain(false);
      clearTaskDraft(editor.record, editor.defaults);
      const records = result.records;
      onSaved(result.record || records?.find((row) => row.id === request.args.id), records);
    } catch (caught) {
      const unknown = isUnknownOutcome(caught);
      if (!unknown) pending.current = null;
      if (caught.code === 'REVISION_CONFLICT') onRefresh?.();
      setUncertain(unknown);
      setError(
        unknown
          ? 'Result unknown. Retry will use the same request.'
          : caught.code === 'REVISION_CONFLICT'
            ? 'REVISION_CONFLICT: This task changed elsewhere. Review your draft, then reopen the latest revision.'
            : caught.code || caught.message || 'Could not save task',
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const submit = ({ title, data, project_id, area_id, moveTree }) => {
    if (inFlight.current || pending.current || taskPending) return;
    if (!title.trim()) {
      setError('Enter a task name');
      return;
    }
    if (
      ['done', 'completed'].includes(String(data.status || '').toLowerCase()) &&
      !isTaskDone(editor.record || {})
    ) {
      setError('Complete the task using its circle so subtasks are completed too.');
      return;
    }
    const record = editor.record;
    const defaults = editor.defaults || {};
    const args = record
      ? {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: mutationKey(),
          title,
          data,
          project_id,
          area_id,
        }
      : inlineCreateRequest(title, { ...defaults, data, project_id, area_id });
    pending.current = { op: record ? (moveTree ? 'move_tree' : 'update') : 'create', args };
    void send(pending.current);
  };
  return (
    <TaskEditor
      record={editor.record}
      defaults={editor.defaults}
      taskRecords={records.Task || []}
      projects={projects}
      sections={sections}
      catalog={catalog}
      onClose={() => {
        if (!inFlight.current && !pending.current) onClose();
      }}
      onSubmit={submit}
      busy={saving || taskPending}
      onArchive={
        editor.record && archive && !uncertain
          ? () => {
              if (inFlight.current || pending.current || taskPending) return;
              if (archive(editor.record)) {
                clearTaskDraft(editor.record, editor.defaults);
                onClose();
              }
            }
          : undefined
      }
      error={error}
      onRetry={uncertain ? () => send(pending.current) : undefined}
      retryLabel={uncertain ? 'Retry request' : 'Save task'}
    />
  );
}
