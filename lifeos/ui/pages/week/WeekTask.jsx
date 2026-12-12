import React, { useContext, useId } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { useTaskContextActions } from '../../entities/task/context-actions.mjs';
import { touchTaskDragProps, usesTouchTaskDrag } from '../../features/task-sections/task-drag.mjs';
import { ActiveTaskWritesContext, CompletionContext } from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { useDraggable } from '@dnd-kit/core';
import { Circle, CircleCheck, GripVertical, Ellipsis } from 'lucide-react';
import { taskDurationLabel, taskLabels, taskPriority } from '../../entities/task/presentation.mjs';
import { useTaskRecordDates } from '../../entities/task/useTaskRecordDates.mjs';
import { TaskMetadata } from '../../entities/task/TaskMetadata.jsx';
import { taskRepeatLabel } from '../../entities/task/recurrence-label.mjs';
import { isPending } from './week-dates.mjs';

export function WeekTaskCard({
  record,
  destination,
  move,
  showSchedule = false,
  overlay = false,
  busy,
  phase,
  drag,
  dragDisabled,
  onOpen,
  onComplete,
  onChooseDay,
  contextActions,
  onRetry,
}) {
  const metadataId = useId();
  const touch = usesTouchTaskDrag();
  const source = useTaskContextActions(record, contextActions || [], busy || overlay);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const complete = isTaskDone(record);
  const priority = taskPriority(record.data?.priority);
  const labels = taskLabels(record.data?.labels);
  const dates = useTaskRecordDates(record)
    .filter(
      (date) => date.key === 'deadline' || showSchedule || date.time || date.tone === 'overdue',
    )
    .map((date) =>
      !showSchedule && date.time && date.tone !== 'overdue' ? { ...date, label: date.time } : date,
    );
  const repeat = taskRepeatLabel(record.data);
  const duration = taskDurationLabel(record.data?.estimate_minutes);
  const metadata = Boolean(destination || dates.length || repeat || labels.length || duration);
  const unconfirmed = !overlay && move?.status === 'unknown';
  return (
    <>
      <div className="week-view-task-main">
        {overlay ? (
          <span className={'week-view-complete priority-' + priority}>
            <Circle size={18} />
          </span>
        ) : (
          <button
            type="button"
            className={'week-view-complete priority-' + priority}
            aria-label={(complete ? 'Reopen ' : 'Complete ') + record.title}
            disabled={!onComplete || busy}
            aria-busy={activeWrite || undefined}
            onClick={() => onComplete(record)}
          >
            {activeWrite ? (
              <Spinner />
            ) : complete || phase === 'leaving' ? (
              <CircleCheck size={18} aria-hidden="true" />
            ) : (
              <Circle size={18} aria-hidden="true" />
            )}
          </button>
        )}
        {overlay ? (
          <span className="week-view-title">{record.title}</span>
        ) : (
          <button
            type="button"
            className="week-view-title"
            aria-describedby={metadata ? metadataId : undefined}
            disabled={busy}
            onClick={() => {
              if (usesNativeActionMenu() || window.matchMedia?.('(max-width: 760px)').matches)
                onOpen?.('Task', record, null, null, source);
              else onOpen?.('Task', record);
            }}
          >
            {record.title}
          </button>
        )}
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
      {(metadata || unconfirmed) && (
        <div className="week-view-task-meta">
          <TaskMetadata
            id={metadataId}
            dates={dates}
            labels={labels}
            repeat={repeat}
            duration={duration}
            destination={destination}
          />
          {unconfirmed && (
            <div className="week-move-state" role="status">
              Not confirmed{' '}
              <button type="button" onClick={() => onRetry(record.id)}>
                Retry
              </button>
            </div>
          )}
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
      <div className="week-task-body">
        <WeekTaskCard
          record={record}
          busy={busy}
          phase={phase}
          drag={drag}
          dragDisabled={dragDisabled}
          move={move}
          {...props}
        />
      </div>
    </article>
  );
}
