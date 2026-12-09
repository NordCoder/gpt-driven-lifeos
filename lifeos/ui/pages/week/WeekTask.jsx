import React, { useContext } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { ActiveTaskWritesContext, CompletionContext } from '../../entities/task/contexts.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { useDraggable } from '@dnd-kit/core';
import { Circle, CircleCheck, GripVertical, Repeat2, Tag, Ellipsis } from 'lucide-react';
import {
  labelColor,
  taskDates,
  taskLabels,
  taskPriority,
} from '../../entities/task/presentation.mjs';
import { TaskDate } from '../../entities/task/TaskDate.jsx';
import { isPending } from './week-dates.mjs';

export function WeekTaskCard({
  record,
  projectName,
  move,
  showSchedule = false,
  overlay = false,
  busy,
  phase,
  drag,
  onOpen,
  onComplete,
  onChooseDay,
  onRetry,
}) {
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const complete = isTaskDone(record);
  const priority = taskPriority(record.data?.priority);
  const labels = taskLabels(record.data?.labels);
  const dates = taskDates(record.data).filter(
    (date) => date.key === 'deadline' || showSchedule || date.time,
  );
  const metadata =
    projectName ||
    dates.length ||
    record.data?.repeat ||
    labels.length ||
    move?.status === 'unknown';
  return (
    <>
      <div className="week-view-task-main">
        {overlay ? (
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
        )}
        {overlay ? (
          <span className={'week-view-complete priority-' + priority}>
            <Circle size={17} />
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
              <CircleCheck size={17} aria-hidden="true" />
            ) : (
              <Circle size={17} aria-hidden="true" />
            )}
          </button>
        )}
        {overlay ? (
          <span className="week-view-title">{record.title}</span>
        ) : (
          <button
            type="button"
            className="week-view-title"
            disabled={busy}
            onClick={() => onOpen?.('Task', record)}
          >
            {record.title}
          </button>
        )}
        {!overlay && (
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
      {Boolean(metadata) && (
        <div className="week-view-task-meta">
          {projectName && (
            <span className="week-project-name" title={projectName}>
              {projectName}
            </span>
          )}
          {dates.map((date) => (
            <TaskDate
              key={date.key}
              date={!showSchedule && date.time ? { ...date, label: date.time } : date}
            />
          ))}
          {record.data?.repeat && (
            <span className="week-repeat" title={record.data.repeat}>
              <Repeat2 size={12} aria-hidden="true" /> Repeat
            </span>
          )}
          {labels.length > 0 && (
            <div className="week-labels">
              {labels.map((label) => (
                <span key={label} className={'label-' + labelColor(label)}>
                  <Tag size={11} aria-hidden="true" /> {label}
                </span>
              ))}
            </div>
          )}
          {!overlay && move?.status === 'unknown' && (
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

export function WeekTask({ record, pending, move, ...props }) {
  const busy = isPending(pending, record) || Boolean(move);
  const activeWrite = useContext(ActiveTaskWritesContext).has(record.id);
  const phase = useContext(CompletionContext).get(record.id);
  const drag = useDraggable({ id: record.id, disabled: busy });
  return (
    <article
      ref={drag.setNodeRef}
      data-task-id={record.id}
      className={`week-view-task${drag.isDragging ? ' is-dragging' : ''}${phase ? ' is-' + phase : ''}`}
      data-completion-phase={phase}
      aria-busy={activeWrite || undefined}
    >
      <div className="week-task-body">
        <WeekTaskCard
          record={record}
          busy={busy}
          phase={phase}
          drag={drag}
          move={move}
          {...props}
        />
      </div>
    </article>
  );
}
