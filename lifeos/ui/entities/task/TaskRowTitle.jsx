import React, { useId } from 'react';
import { isTaskDone } from './status.mjs';
import { statusText } from '../record/presentation.mjs';
import { taskDurationLabel, taskLabels } from './presentation.mjs';
import { taskRepeatLabel } from './recurrence-label.mjs';
import { navigateTaskRow } from './row-navigation.mjs';
import { TaskMetadata } from './TaskMetadata.jsx';

export function TaskRowTitle({
  ref,
  record,
  dates,
  destination,
  className,
  metadataClassName,
  preview = false,
  disabled,
  onClick,
  onKeyDown,
}) {
  const id = useId();
  const Title = preview ? 'span' : 'button';
  const data = record.data || {};
  const text = data.description?.trim();
  const description = text && text !== record.title.trim() ? text : '';
  const labels = taskLabels(data.labels);
  const status =
    data.status && data.status.toLowerCase() !== 'todo' && !isTaskDone(record)
      ? statusText(data.status)
      : undefined;
  const repeat = taskRepeatLabel(data);
  const duration = taskDurationLabel(data.estimate_minutes);
  const hasMetadata = Boolean(
    dates.length || labels.length || status || repeat || duration || destination,
  );
  const details = [];
  if (description) details.push(id + '-description');
  if (hasMetadata) details.push(id + '-meta');

  return (
    <Title
      ref={ref}
      type={preview ? undefined : 'button'}
      className={className ? 'task-row-title ' + className : 'task-row-title'}
      aria-labelledby={preview ? undefined : id}
      aria-describedby={!preview && details.length ? details.join(' ') : undefined}
      disabled={preview ? undefined : disabled}
      onClick={preview ? undefined : onClick}
      onKeyDown={
        preview
          ? undefined
          : (event) => {
              onKeyDown?.(event);
              navigateTaskRow(event);
            }
      }
    >
      <span className="task-row-name" id={id}>
        {record.title}
      </span>
      {description && (
        <span className="task-row-description" id={id + '-description'}>
          {description}
        </span>
      )}
      {hasMetadata && (
        <TaskMetadata
          id={id + '-meta'}
          className={metadataClassName}
          dates={dates}
          labels={labels}
          status={status}
          repeat={repeat}
          duration={duration}
          destination={destination}
        />
      )}
    </Title>
  );
}
