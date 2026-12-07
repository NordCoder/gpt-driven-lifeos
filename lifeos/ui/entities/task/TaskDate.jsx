import React from 'react';
import { CalendarDays, Clock } from 'lucide-react';

export function TaskDate({ date }) {
  const Icon = date.key === 'deadline' ? CalendarDays : Clock;
  const title = date.title + ': ' + date.date;
  return (
    <time
      className={'task-row-date tone-' + date.tone}
      dateTime={date.date}
      title={title}
      aria-label={date.title + ': ' + date.label}
    >
      <Icon size={13} aria-hidden="true" />
      <span>{date.label}</span>
    </time>
  );
}
