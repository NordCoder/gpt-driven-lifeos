import React, { useContext } from 'react';
import { TaskRowCheck } from '../../entities/task/TaskRowCheck.jsx';
import { usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { useTaskContextActions } from '../../entities/task/context-actions.mjs';
import { touchTaskDragProps, usesTouchTaskDrag } from '../../features/task-sections/task-drag.mjs';
import { ActiveTaskWritesContext, CompletionContext } from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { useDraggable } from '@dnd-kit/core';
import { GripVertical, Ellipsis } from 'lucide-react';
import { useTaskRecordDates } from '../../entities/task/useTaskRecordDates.mjs';
import { TaskRowTitle } from '../../entities/task/TaskRowTitle.jsx';
import { isPending, taskDate } from './week-dates.mjs';

export function WeekTaskCard({
  record,
  destination,
  move,
  showSchedule = false,
  overlay = false,
  completing,
  busy,
  drag,
  dragDisabled,
  onOpen,
  onComplete,
  onChooseDay,
  contextActions,
  onRetry,
}) {
  const touch = usesTouchTaskDrag();
  const source = useTaskContextActions(record, contextActions || [], busy || overlay);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  // Every entry in a week day is scheduled. Today can also contain deadline-only rows.
  const dates = useTaskRecordDates(record, showSchedule ? undefined : taskDate(record)).filter(
    (date) => date.key === 'deadline' || showSchedule || date.time || date.tone === 'overdue',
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
          completing={completing}
          onComplete={onComplete}
          preview={overlay}
        />
        <div className="task-row-content">
          <TaskRowTitle
            record={record}
            dates={dates}
            destination={destination}
            className="week-view-title"
            metadataClassName="week-view-task-meta"
            preview={overlay}
            disabled={busy}
            onClick={() => {
              if (usesNativeActionMenu() || window.matchMedia?.('(max-width: 760px)').matches)
                onOpen?.('Task', record, null, null, source);
              else onOpen?.('Task', record);
            }}
          />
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
      <div className={'week-task-body task task-row' + (isTaskDone(record) ? ' is-complete' : '')}>
        <WeekTaskCard
          record={record}
          busy={busy}
          completing={phase === 'leaving'}
          drag={drag}
          dragDisabled={dragDisabled}
          move={move}
          {...props}
        />
      </div>
    </article>
  );
}
