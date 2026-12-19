import React, { useContext, useId } from 'react';
import { TaskRowCheck } from '../../entities/task/TaskRowCheck.jsx';
import { statusText } from '../../entities/record/presentation.mjs';
import { usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { useTaskContextActions } from '../../entities/task/context-actions.mjs';
import { touchTaskDragProps, usesTouchTaskDrag } from '../../features/task-sections/task-drag.mjs';
import { ActiveTaskWritesContext, CompletionContext } from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { useDraggable } from '@dnd-kit/core';
import { GripVertical, Ellipsis } from 'lucide-react';
import { taskDurationLabel, taskLabels } from '../../entities/task/presentation.mjs';
import { useTaskRecordDates } from '../../entities/task/useTaskRecordDates.mjs';
import { TaskDescription, TaskMetadata } from '../../entities/task/TaskMetadata.jsx';
import { taskRepeatLabel } from '../../entities/task/recurrence-label.mjs';
import { isPending, taskDate } from './week-dates.mjs';

export function WeekTaskCard({
  record,
  destination,
  move,
  showSchedule = false,
  overlay = false,
  busy,
  drag,
  dragDisabled,
  onOpen,
  onComplete,
  onChooseDay,
  contextActions,
  onRetry,
}) {
  const Title = overlay ? 'span' : 'button';
  const metadataId = useId();
  const touch = usesTouchTaskDrag();
  const source = useTaskContextActions(record, contextActions || [], busy || overlay);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const status = record.data?.status;
  const statusLabel =
    status && !['todo', 'done', 'completed'].includes(status.toLowerCase())
      ? statusText(status)
      : undefined;
  const labels = taskLabels(record.data?.labels);
  // Every entry in a week day is scheduled. Today can also contain deadline-only rows.
  const dates = useTaskRecordDates(record, showSchedule ? undefined : taskDate(record)).filter(
    (date) => date.key === 'deadline' || showSchedule || date.time || date.tone === 'overdue',
  );
  const repeat = taskRepeatLabel(record.data);
  const duration = taskDurationLabel(record.data?.estimate_minutes);
  const metadata = Boolean(
    statusLabel || destination || dates.length || repeat || labels.length || duration,
  );
  const unconfirmed = !overlay && move?.status === 'unknown';
  return (
    <>
      <div className="week-view-task-main">
        <TaskRowCheck
          record={record}
          className="week-view-complete"
          pending={busy}
          activeWrite={!overlay && activeWrite}
          onComplete={onComplete}
          preview={overlay}
        />
        <div className="task-row-content">
          <Title
            className="week-view-title task-row-title"
            type={overlay ? undefined : 'button'}
            aria-label={record.title}
            aria-describedby={metadata ? metadataId : undefined}
            disabled={overlay ? undefined : busy}
            onClick={
              overlay
                ? undefined
                : () => {
                    if (usesNativeActionMenu() || window.matchMedia?.('(max-width: 760px)').matches)
                      onOpen?.('Task', record, null, null, source);
                    else onOpen?.('Task', record);
                  }
            }
          >
            <span className="task-row-name">{record.title}</span>
            <TaskDescription record={record} />
            {metadata && (
              <span className="week-view-task-meta">
                <TaskMetadata
                  id={metadataId}
                  dates={dates}
                  labels={labels}
                  status={statusLabel}
                  repeat={repeat}
                  duration={duration}
                  destination={destination}
                />
              </span>
            )}
          </Title>
        </div>
        {!touch &&
          !dragDisabled &&
          (overlay ? (
            <span className="week-view-drag">
              <GripVertical size={15} />
            </span>
          ) : (
            <button
              type="button"
              className="week-view-drag"
              aria-label={'Drag ' + record.title}
              disabled={busy}
              ref={drag.setActivatorNodeRef}
              {...drag.attributes}
              {...drag.listeners}
            >
              <GripVertical size={15} aria-hidden="true" />
            </button>
          ))}
        {!overlay && !usesNativeActionMenu() && (
          <button
            className="week-task-menu"
            type="button"
            aria-label={'Move ' + record.title}
            disabled={busy}
            onClick={() => onChooseDay(record)}
          >
            <Ellipsis size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {unconfirmed && (
        <div className="week-move-state" role="status">
          Not confirmed{' '}
          <button type="button" onClick={() => onRetry(record.id)}>
            Retry
          </button>
        </div>
      )}
    </>
  );
}

export function WeekTask({ record, pending, move, dragDisabled = false, ...props }) {
  const busy = isPending(pending, record) || Boolean(move);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const phase = useContext(CompletionContext).get(record.id);
  const drag = useDraggable({ id: record.id, disabled: busy || dragDisabled });
  const touch = usesTouchTaskDrag();
  return (
    <article
      ref={drag.setNodeRef}
      data-task-id={record.id}
      className={
        `week-view-task${drag.isDragging ? ' is-dragging' : ''}${phase ? ' is-' + phase : ''}` +
        (touch ? ' is-touch-week-task' : '') +
        (touch && !busy && !dragDisabled ? ' is-touch-order' : '')
      }
      {...(touch
        ? touchTaskDragProps(drag, record.id, { disabled: busy || dragDisabled, week: true })
        : {})}
      data-completion-phase={phase}
      aria-busy={activeWrite || undefined}
    >
      <div
        className={
          'week-task-body task task-row' +
          (isTaskDone(record) ? ' is-complete' : '') +
          (phase ? ' is-' + phase : '')
        }
      >
        <WeekTaskCard
          record={record}
          busy={busy}
          drag={drag}
          dragDisabled={dragDisabled}
          move={move}
          {...props}
        />
      </div>
    </article>
  );
}
