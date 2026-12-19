import React from 'react';
import { Check } from 'lucide-react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { isTaskDone, isTaskCancelled } from './status.mjs';
import { advanceAfterCompletion, navigateTaskRow } from './row-navigation.mjs';
import { taskPriority } from './presentation.mjs';

export function TaskRowCheck({
  record,
  pending,
  activeWrite,
  completing,
  onComplete,
  preview = false,
  className = '',
}) {
  const Control = preview ? 'span' : 'button';
  const priority = taskPriority(record.data?.priority);
  const complete = isTaskDone(record);
  const cancelled = isTaskCancelled(record);
  return (
    <Control
      type={preview ? undefined : 'button'}
      className={className + ' task-row-check priority-' + priority}
      aria-label={complete ? `Reopen ${record.title}` : `Complete ${record.title}`}
      title={
        cancelled
          ? 'Edit status to reactivate'
          : priority === 'normal'
            ? undefined
            : priority + ' priority'
      }
      disabled={preview ? undefined : !onComplete || pending || cancelled}
      aria-busy={activeWrite || undefined}
      onKeyDown={
        preview
          ? undefined
          : (event) => {
              if (event.key === 'Enter' && event.repeat) event.preventDefault();
              else navigateTaskRow(event);
            }
      }
      onClick={
        preview
          ? undefined
          : (event) => {
              if (event.detail === 0) advanceAfterCompletion(event.currentTarget);
              onComplete?.(record);
            }
      }
    >
      {activeWrite && !completing ? (
        <Spinner />
      ) : (
        <span className="task-row-circle">
          <Check size={13} strokeWidth={2.2} aria-hidden="true" />
        </span>
      )}
    </Control>
  );
}
