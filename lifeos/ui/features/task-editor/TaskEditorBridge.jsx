import React, { useContext, useRef, useState } from 'react';
import TaskEditor, { clearTaskDraft } from './TaskEditor.jsx';
import { MobileTaskView } from './MobileTaskView.jsx';
import { api, mutationKey, isUnknownOutcome } from '../../shared/api/client.mjs';
import { taskWritePreview } from './model/task-write-preview.mjs';
import { inlineCreateRequest } from './model/inline-create.mjs';
import { mobileTaskPatch, mobileSubtaskDefaults } from './model/mobile-task-patch.mjs';
import {
  ActiveTaskWritesContext,
  InlineTaskContext,
  ArchiveContext,
  PendingContext,
} from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';

export function TaskEditorBridge({
  attachments,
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
  const [field, setField] = useState(editor.record ? editor.taskField || null : null);
  const detail = Boolean(editor.record);
  const creatingChild = detail && field === 'subtask';
  const record = detail ? (creatingChild ? null : detailRecord) : editor.record;
  const defaults = creatingChild ? mobileSubtaskDefaults(detailRecord, sections) : editor.defaults;
  const inline = useContext(InlineTaskContext);
  const archive = useContext(ArchiveContext);
  const taskId = (record || detailRecord)?.id;
  const taskPending = useContext(PendingContext).has(taskId);
  const taskWriting = useContext(ActiveTaskWritesContext).has(taskId);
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
    inline?.setModalPreview?.(request.preview);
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
      inline?.setModalPreview?.(null);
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
    pending.current.preview = taskWritePreview(
      { ...pending.current, view: editor.origin },
      records.Task || [],
    );
    void send(pending.current);
  };

  const archiveRecord = (target) => {
    if (inFlight.current || pending.current || taskPending || !archive) return;
    if (archive(target)) {
      clearTaskDraft(target, defaults);
      onClose();
    }
  };

  const siblings = (records.Task || []).filter(
    (row) =>
      !row.archived_at &&
      (row.data?.parent_id || null) === (detailRecord?.data?.parent_id || null) &&
      (row.project_id || null) === (detailRecord?.project_id || null) &&
      (row.area_id || null) === (detailRecord?.area_id || null) &&
      (row.data?.subject_id || null) === (detailRecord?.data?.subject_id || null) &&
      (row.data?.section_id || null) === (detailRecord?.data?.section_id || null),
  );
  const siblingIndex = siblings.findIndex((row) => row.id === detailRecord?.id);
  function switchSibling(row) {
    if (!row || inFlight.current || pending.current || field) return;
    setDetailRecord(row);
    setTrail([]);
  }

  const editorForm = (
    <TaskEditor
      key={detail ? detailRecord.id + ':' + field : 'composer'}
      record={record}
      defaults={defaults}
      taskRecords={records.Task || []}
      projects={projects}
      sections={sections}
      catalog={catalog}
      mobileMode={mobile}
      desktopMode={!mobile}
      embedded={detail && !mobile}
      mobileField={detail && !creatingChild ? field : null}
      onClose={closeEditor}
      onSubmit={submit}
      busy={saving || taskPending}
      spinning={saving || taskWriting}
      error={error}
      onRetry={uncertain ? () => send(pending.current) : undefined}
      retryLabel={uncertain ? 'Retry request' : 'Save task'}
    />
  );
  if (detail && (!mobile || !field)) {
    return (
      <MobileTaskView
        attachments={attachments}
        key={detailRecord.id}
        record={detailRecord}
        contextActionSource={editor.taskActions}
        knownRows={records.Task || []}
        projects={projects}
        sections={sections}
        catalog={catalog}
        retries={retries}
        desktop={!mobile}
        editingField={!mobile ? field : null}
        editorContent={!mobile ? editorForm : null}
        onCancelEdit={closeEditor}
        onPrevious={
          !mobile && !trail.length && siblingIndex > 0
            ? () => switchSibling(siblings[siblingIndex - 1])
            : undefined
        }
        onNext={
          !mobile && !trail.length && siblingIndex >= 0 && siblingIndex < siblings.length - 1
            ? () => switchSibling(siblings[siblingIndex + 1])
            : undefined
        }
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
  return editorForm;
}
