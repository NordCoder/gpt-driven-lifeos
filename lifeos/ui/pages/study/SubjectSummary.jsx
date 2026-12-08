import React from 'react';
import { CalendarDays, ExternalLink } from 'lucide-react';
import { dueLabel, dueTone } from '../../entities/task/dates.mjs';
import { subjectSummary } from './subject-summary.mjs';

export function SubjectSummary({ subject, details = false, detailsOnly = false }) {
  const { scores, deadline, teacher, resource } = subjectSummary(subject);
  if (
    detailsOnly
      ? !teacher && !resource
      : !scores && !deadline && !(details && (teacher || resource))
  )
    return null;
  return (
    <span className={'subject-summary' + (details ? ' is-detail' : '')}>
      {!detailsOnly && scores && (
        <span className="subject-score">
          <progress
            aria-label={'Recorded score for ' + subject.title}
            value={scores.progress}
            max={100}
          />
          <span>
            {scores.points} / {scores.maximum}
          </span>
        </span>
      )}
      {!detailsOnly && deadline && (
        <time
          className={'subject-deadline due-' + dueTone(deadline)}
          dateTime={deadline}
          title="Recorded subject deadline"
        >
          <CalendarDays size={13} aria-hidden="true" /> {dueLabel(deadline)}
        </time>
      )}
      {details && teacher && <span>{teacher}</span>}
      {details && resource && (
        <a href={resource} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Materials
        </a>
      )}
    </span>
  );
}
