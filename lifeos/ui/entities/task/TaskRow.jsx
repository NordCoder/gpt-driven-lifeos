import React, { useContext, useId } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { CalendarDays, Check, Pencil } from 'lucide-react';
import {
  ArchiveContext,
  CompletionContext,
  InlineTaskContext,
  PendingContext,
  ActiveTaskWritesContext,
} from './contexts.mjs';
import TaskEditor from '../../features/task-editor/TaskEditor.jsx';
import { isTaskDone, isTaskCancelled } from './status.mjs';
import { taskDurationLabel, taskLabels, taskPriority } from './presentation.mjs';
import { useTaskRecordDates } from './useTaskRecordDates.mjs';
import { statusText } from '../record/presentation.mjs';
import { TaskMetadata } from './TaskMetadata.jsx';
import { taskRepeatLabel } from './recurrence-label.mjs';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { useTaskContextActions } from './context-actions.mjs';

export function TaskRow({
  record,
  onOpen,
  onComplete,
  onAddSubtask,
  extraActions = [],
  destination,
}) {
  const metadataId = useId();
  const archive = useContext(ArchiveContext);
  const inline = useContext(InlineTaskContext);
  const editKey = inline?.active + ':edit:' + record.id;
  const draft = inline?.drafts.get(editKey);
  const own = inline?.pending?.key === editKey;
  const desktopEdit = Boolean(
    inline?.openEdit && window.matchMedia?.('(min-width: 761px)').matches,
  );
  const startEdit = () => {
    if (desktopEdit && !pending) inline.openEdit(editKey, record);
  };
  const pending = useContext(PendingContext).has(record.id);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const phase = useContext(CompletionContext).get(record.id);
  const complete = isTaskDone(record);
  const cancelled = isTaskCancelled(record);
  const data = record.data || {};
  const priority = taskPriority(data.priority);
  const dates = useTaskRecordDates(record);
  const labels = taskLabels(data.labels);
  const status =
    data.status && !['todo', 'done', 'completed'].includes(data.status.toLowerCase())
      ? data.status
      : '';
  const repeat = taskRepeatLabel(data);
  const duration = taskDurationLabel(data.estimate_minutes);
  const hasMetadata = Boolean(
    dates.length || labels.length || status || repeat || duration || destination,
  );
  const contextActions = useTaskContextActions(
    record,
    extraActions,
    pending || Boolean(draft?.record),
  );
  const actions = [
    { label: 'Edit task', onSelect: () => onOpen('Task', record) },
    ...(desktopEdit ? [{ label: 'Edit inline', onSelect: startEdit }] : []),
    ...(onAddSubtask ? [{ label: 'Add subtask', onSelect: () => onAddSubtask(record) }] : []),
    ...extraActions,
    ...(archive ? [{ label: 'Archive task', onSelect: () => archive(record) }] : []),
  ];
  if (draft?.record) {
    const unknown = own && inline.pending.phase === 'unknown';
    return (
      <div className="task-row-inline-editor" data-task-id={record.id}>
        <TaskEditor
          key={editKey + ':' + draft.generation}
          inline
          desktopMode
          record={draft.record}
          taskRecords={inline.taskRecords}
          projects={inline.projects}
          sections={inline.sections}
          catalog={inline.catalog}
          busy={Boolean(own && inline.pending.phase === 'saving') || pending}
          spinning={Boolean(own && inline.pending.phase === 'saving') || activeWrite}
          submitDisabled={Boolean(inline.pending && !own)}
          error={unknown ? 'Result unknown. Retry uses the same request.' : draft.error}
          onRetry={unknown ? inline.retry : undefined}
          retryLabel={unknown ? 'Retry request' : 'Save'}
          onClose={() => inline.clear(editKey)}
          onSubmit={(values) => inline.submit(editKey, values)}
        />
      </div>
    );
  }
  return (
    <div
      className={'task task-row' + (complete ? ' is-complete' : '') + (phase ? ' is-' + phase : '')}
      data-task-id={record.id}
      data-completion-phase={phase}
    >
      <div className="task-row-inner">
        <button
          type="button"
          className={'task-row-check priority-' + priority}
          aria-label={complete ? `Reopen ${record.title}` : `Complete ${record.title}`}
          title={
            cancelled
              ? 'Edit status to reactivate'
              : priority === 'normal'
                ? undefined
                : priority + ' priority'
          }
          disabled={!onComplete || pending || cancelled}
          aria-busy={activeWrite || undefined}
          onClick={() => onComplete?.(record)}
        >
          {activeWrite ? (
            <Spinner />
          ) : (
            <span className="task-row-circle">
              <Check size={13} strokeWidth={2.2} aria-hidden="true" />
            </span>
          )}
        </button>
        <div className="task-row-content">
          <button
            type="button"
            className="task-row-title"
            aria-label={record.title}
            aria-describedby={hasMetadata ? metadataId : undefined}
            disabled={pending}
            onClick={(event) => {
              if (desktopEdit && event.altKey) startEdit();
              else if (
                extraActions.length &&
                (usesNativeActionMenu() || window.matchMedia?.('(max-width: 760px)').matches)
              )
                onOpen('Task', record, null, null, contextActions);
              else onOpen('Task', record);
            }}
            onKeyDown={(event) => {
              if (
                desktopEdit &&
                (event.ctrlKey || event.metaKey) &&
                event.key.toLowerCase() === 'e'
              ) {
                event.preventDefault();
                startEdit();
              }
            }}
          >
            <span className="task-row-name">{record.title}</span>
            <TaskMetadata
              id={metadataId}
              dates={dates}
              labels={labels}
              status={status ? statusText(status) : undefined}
              repeat={repeat}
              duration={duration}
              destination={destination}
            />
          </button>
        </div>
        {desktopEdit && (
          <div className="task-row-desktop-actions">
            <button
              type="button"
              className="ghost-button"
              aria-label={'Edit inline ' + record.title}
              title="Edit inline (Alt+click)"
              disabled={pending || Boolean(inline.pending)}
              onClick={startEdit}
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              className="ghost-button"
              aria-label={'Edit scheduled date of ' + record.title}
              title="Scheduled date"
              disabled={pending}
              onClick={() => inline.openField?.(record, 'schedule')}
            >
              <CalendarDays size={15} />
            </button>
          </div>
        )}
        {!usesNativeActionMenu() && (
          <ActionMenu label={`Actions for ${record.title}`} actions={actions} disabled={pending} />
        )}
      </div>
    </div>
  );
}
