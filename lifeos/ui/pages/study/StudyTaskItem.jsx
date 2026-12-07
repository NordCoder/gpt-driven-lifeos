import React, { useContext } from 'react';
import { CompletionContext } from '../../entities/task/contexts.mjs';
import { Check, Circle } from 'lucide-react';
import { isTaskDone as isDone } from '../../entities/task/status.mjs';
import { taskDates } from '../../entities/task/presentation.mjs';
import { TaskDate } from '../../entities/task/TaskDate.jsx';
import { statusTone } from './subject-status.mjs';

export function TaskItem({ task, onOpen, onComplete, pending }) {
  const complete = isDone(task);
  const phase = useContext(CompletionContext).get(task.id);
  const dates = taskDates(task.data);
  return (
    <div
      className={
        'study-item study-task' + (complete ? ' is-complete' : '') + (phase ? ' is-' + phase : '')
      }
      data-completion-phase={phase}
    >
      <button
        type="button"
        className="study-complete"
        aria-label={complete ? `Reopen ${task.title}` : `Complete ${task.title}`}
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() => onComplete?.(task)}
      >
        {complete || phase ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Circle size={16} aria-hidden="true" />
        )}
      </button>
      <button type="button" className="study-item-title" onClick={() => onOpen?.('Task', task)}>
        {task.title}
      </button>
      {dates.length > 0 && (
        <span className="study-item-meta study-task-dates">
          {dates.map((date) => (
            <TaskDate key={date.key} date={date} />
          ))}
        </span>
      )}
      <span className={`study-status study-status-${statusTone(task.data?.status)}`}>
        {task.data?.status || 'todo'}
      </span>
    </div>
  );
}
