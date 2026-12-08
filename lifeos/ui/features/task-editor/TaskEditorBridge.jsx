import React, { useContext, useRef, useState } from 'react';
import TaskEditor, { clearTaskDraft } from './TaskEditor.jsx';
import { MobileTaskView } from './MobileTaskView.jsx';
import { api, mutationKey, isUnknownOutcome } from '../../shared/api/client.mjs';
import { inlineCreateRequest } from './model/inline-create.mjs';
import { mobileTaskPatch, mobileSubtaskDefaults } from './model/mobile-task-patch.mjs';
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
  onPatched,
  onComplete,
  onNavigate,
  retries,
}) {
  // Presentation is fixed for the lifetime of an open editor so rotating
  // a device or resizing the window cannot discard an unsaved draft.
  const [mobile] = useState(() => window.matchMedia?.('(max-width: 760px)').matches ?? false);
  const [detailRecord, setDetailRecord] = useState(editor.record);
  const [trail, setTrail] = useState([]);
  const [field, setField] = useState(null);
  const detail = mobile && Boolean(editor.record);
  const creatingChild = detail && field === 'subtask';
  const record = detail ? (creatingChild ? null : detailRecord) : editor.record;
  const defaults = creatingChild ? mobileSubtaskDefaults(detailRecord, sections) : editor.defaults;
  const archive = useContext(ArchiveContext);
  const taskPending = useContext(PendingContext).has((record || detailRecord)?.id);
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [uncertain, setUncertain] = useState(false);
  const pending = useRef(null);
  const inFlight = useRef(false);

  const closeEditor = () => {
    if (inFlight.current || pending.current) return;
    if (detail && field) {
      setField(null);
      setError('');
    } else onClose();
  };

  const send = async (request) => {
    if (!request || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await api(request.op, request.args);
      pending.current = null;
      setUncertain(false);
      clearTaskDraft(request.record, request.defaults);
      const changed = result.records;
      const saved = result.record || changed?.find((row) => row.id === request.args.id);
      if (request.keepOpen) {
        if (request.record && saved) setDetailRecord(saved);
        onPatched?.(saved, changed);
        setField(null);
      } else onSaved(saved, changed);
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

  const submit = (values) => {
    const { title, data, project_id, area_id, moveTree } = values;
    if (inFlight.current || pending.current || taskPending) return;
    if (!title.trim()) {
      setError('Enter a task name');
      return;
    }
    if (
      ['done', 'completed'].includes(String(data.status || '').toLowerCase()) &&
      !isTaskDone(record || {})
    ) {
      setError('Complete the task using its circle so subtasks are completed too.');
      return;
    }
    const patch = record && detail ? mobileTaskPatch(record, field, values) : null;
    if (patch && !Object.keys(patch).length) {
      setField(null);
      setError('');
      return;
    }
    const args = record
      ? {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: mutationKey(),
          ...(patch || { title, data, project_id, area_id }),
        }
      : inlineCreateRequest(title, { ...defaults, data, project_id, area_id });
    if (!args) return;
    pending.current = {
      op: record ? (moveTree ? 'move_tree' : 'update') : 'create',
      args,
      keepOpen: detail,
      record,
      defaults,
    };
    void send(pending.current);
  };

  const archiveRecord = (target) => {
    if (inFlight.current || pending.current || taskPending || !archive) return;
    if (archive(target)) {
      clearTaskDraft(target, defaults);
      onClose();
    }
  };

  if (detail && !field) {
    return (
      <MobileTaskView
        key={detailRecord.id}
        record={detailRecord}
        knownRows={records.Task || []}
        projects={projects}
        sections={sections}
        catalog={catalog}
        retries={retries}
        onRecord={setDetailRecord}
        onEdit={setField}
        onClose={onClose}
        onComplete={onComplete}
        onArchive={archive ? () => archiveRecord(detailRecord) : undefined}
        onNavigate={(route) => {
          onClose();
          onNavigate?.(route);
        }}
        onOpenChild={(child) => {
          setTrail((previous) => [...previous, detailRecord]);
          setDetailRecord(child);
        }}
        onBack={
          trail.length
            ? () => {
                setDetailRecord(trail.at(-1));
                setTrail((previous) => previous.slice(0, -1));
              }
            : undefined
        }
      />
    );
  }

  return (
    <TaskEditor
      key={detail ? detailRecord.id + ':' + field : 'composer'}
      record={record}
      defaults={defaults}
      taskRecords={records.Task || []}
      projects={projects}
      sections={sections}
      catalog={catalog}
      mobileMode={mobile}
      mobileField={detail && !creatingChild ? field : null}
      onClose={closeEditor}
      onSubmit={submit}
      busy={saving || taskPending}
      onArchive={
        !mobile && record && archive && !uncertain ? () => archiveRecord(record) : undefined
      }
      error={error}
      onRetry={uncertain ? () => send(pending.current) : undefined}
      retryLabel={uncertain ? 'Retry request' : 'Save task'}
    />
  );
}
