import React, { useContext } from 'react';
import { useInlineTrigger } from '../../shared/ui/useInlineTrigger.mjs';
import { TaskRowCheck } from './TaskRowCheck.jsx';
import { CalendarDays, Pencil } from 'lucide-react';
import {
  ArchiveContext,
  CompletionContext,
  InlineTaskContext,
  PendingContext,
  ActiveTaskWritesContext,
} from './contexts.mjs';
import TaskEditor from '../../features/task-editor/TaskEditor.jsx';
import { isTaskDone } from './status.mjs';
import { useTaskRecordDates } from './useTaskRecordDates.mjs';
import { TaskRowTitle } from './TaskRowTitle.jsx';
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
  groupDay,
}) {
  const archive = useContext(ArchiveContext);
  const inline = useContext(InlineTaskContext);
  const editKey = inline?.active + ':edit:' + record.id;
  const draft = inline?.drafts.get(editKey);
  const own = inline?.pending?.key === editKey;
  const desktopEdit = Boolean(inline?.openEdit);
  const startEdit = () => {
    if (desktopEdit && !pending) inline.openEdit(editKey, record);
  };
  const pending = useContext(PendingContext).has(record.id);
  const trigger = useInlineTrigger(Boolean(draft?.record), pending);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const phase = useContext(CompletionContext).get(record.id);
  const complete = isTaskDone(record);
  const dates = useTaskRecordDates(record, groupDay);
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
        <TaskRowCheck
          record={record}
          pending={pending}
          activeWrite={activeWrite}
          completing={phase === 'leaving'}
          onComplete={onComplete}
        />
        <div className="task-row-content">
          <TaskRowTitle
            ref={trigger}
            record={record}
            dates={dates}
            destination={destination}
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
          />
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
