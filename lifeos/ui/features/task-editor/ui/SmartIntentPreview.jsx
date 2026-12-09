import React from 'react';
import { X } from 'lucide-react';
import { sameIntentSpan } from '../model/temporal-draft.mjs';

const messages = {
  ambiguous: 'Choose which phrase to use.',
  invalid: 'Invalid expression. Kept as text.',
  unsupported: 'This expression is not supported yet. Kept as text.',
  unsupported_reminder: 'Reminders are not supported. Kept as text.',
  unsupported_assignee: 'Assignees are not supported. Kept as text.',
  unknown_project: 'Project not found. Kept as text.',
  ambiguous_project: 'Several projects have this name. Choose a project manually.',
  unknown_section: 'No matching section in this destination. Kept as text.',
  ambiguous_section: 'Several compatible sections have this name. Choose a section manually.',
  manual_conflict: 'Manual choice takes priority.',
  nonexistent_wall_time: 'This local time does not exist. Kept as text.',
  ambiguous_wall_time: 'Choose an unambiguous local time.',
  empty_title: 'Enter a task name.',
};

export function IntentHighlight({ title, applied }) {
  let offset = 0;
  const parts = [];
  for (const span of [...applied].sort((a, b) => a.start - b.start)) {
    parts.push(title.slice(offset, span.start));
    parts.push(<mark key={span.start + ':' + span.end}>{title.slice(span.start, span.end)}</mark>);
    offset = span.end;
  }
  parts.push(title.slice(offset));
  return <>{parts}</>;
}

export function SmartIntentPreview({ candidates, applied, diagnostics, onChoose }) {
  if (!candidates.length) return null;
  const notices = [...new Set(diagnostics.map(({ code }) => messages[code]).filter(Boolean))];
  return (
    <div className="quick-add-intent smart-intent-preview">
      {candidates
        .filter((candidate) => candidate.status === 'valid')
        .map((candidate) => {
          const active = applied.some((span) => sameIntentSpan(span, candidate));
          const label = active
            ? 'Keep ' + candidate.text + ' as text'
            : 'Use ' + candidate.text + ' as ' + candidate.kind;
          return (
            <button
              type="button"
              key={candidate.kind + ':' + candidate.start + ':' + candidate.end}
              className={'smart-intent-token' + (active ? ' is-applied' : '')}
              aria-label={label}
              title={label}
              onClick={() => onChoose(candidate, active)}
            >
              <span>
                {candidate.text}
                {candidate.durationMinutes ? ' · ' + candidate.durationMinutes + ' min' : ''}
              </span>
              {active ? <X size={12} aria-hidden="true" /> : <span aria-hidden="true">+</span>}
            </button>
          );
        })}
      {notices.length > 0 && (
        <span className="smart-intent-notice" aria-live="polite">
          {notices.join(' ')}
        </span>
      )}
    </div>
  );
}
