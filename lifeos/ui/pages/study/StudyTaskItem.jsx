import React from 'react';
import { Check, Circle } from 'lucide-react';
import { isTaskDone as isDone } from '../../entities/task/status.mjs';
import { statusTone } from './subject-status.mjs';

export function TaskItem({ task, onOpen, onComplete, pending }) {
  const complete = isDone(task);
  const due = task.data?.due_date || task.data?.scheduled_at?.slice(0, 10);
  return (
    <div className={'study-item study-task' + (complete ? ' is-complete' : '')}>
      <button
        type="button"
        className="study-complete"
        aria-label={complete ? `Reopen ${task.title}` : `Complete ${task.title}`}
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() => onComplete?.(task)}
      >
        {complete ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Circle size={16} aria-hidden="true" />
        )}
      </button>
      <button type="button" className="study-item-title" onClick={() => onOpen?.('Task', task)}>
        {task.title}
      </button>
      {due && (
        <time className="study-item-meta" dateTime={due}>
          {due}
        </time>
      )}
      <span className={`study-status study-status-${statusTone(task.data?.status)}`}>
        {task.data?.status || 'todo'}
      </span>
    </div>
  );
}
