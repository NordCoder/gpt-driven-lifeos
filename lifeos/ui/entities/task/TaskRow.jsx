import React, { useContext } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { CalendarDays, Check, Pencil, Repeat2, Tag } from 'lucide-react';
import {
  ArchiveContext,
  CompletionContext,
  InlineTaskContext,
  PendingContext,
  ActiveTaskWritesContext,
} from './contexts.mjs';
import TaskEditor from '../../features/task-editor/TaskEditor.jsx';
import { isTaskDone, isTaskCancelled } from './status.mjs';
import { labelColor, taskDates, taskLabels, taskPriority } from './presentation.mjs';
import { statusText } from '../record/presentation.mjs';
import { TaskDate } from './TaskDate.jsx';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';

export function TaskRow({ record, onOpen, onComplete, onAddSubtask, extraActions = [] }) {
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
  const dates = taskDates(data);
  const labels = taskLabels(data.labels);
  const status =
    data.status && !['todo', 'done', 'completed'].includes(data.status.toLowerCase())
      ? data.status
      : '';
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
            disabled={pending}
            onClick={(event) => {
              if (desktopEdit && event.altKey) startEdit();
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
            {record.title}
          </button>
          {(dates.length > 0 || labels.length > 0 || status || data.repeat) && (
            <div className="task-row-meta">
              {dates.map((date) => (
                <TaskDate key={date.key} date={date} />
              ))}
              {status && <span className="task-row-status">{statusText(status)}</span>}
              {data.repeat && (
                <span className="task-row-repeat" title={String(data.repeat)}>
                  <Repeat2 size={13} aria-hidden="true" /> {data.repeat}
                </span>
              )}
              {labels.map((label) => (
                <span className={'task-row-label label-' + labelColor(label)} key={label}>
                  <Tag size={12} aria-hidden="true" /> {label}
                </span>
              ))}
            </div>
          )}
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
        <ActionMenu label={`Actions for ${record.title}`} actions={actions} disabled={pending} />
      </div>
    </div>
  );
}
