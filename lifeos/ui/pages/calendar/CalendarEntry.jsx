import React from 'react';
import { CalendarDays, Clock, Flag } from 'lucide-react';
import { clockLabel } from '../../shared/lib/planning-dates.mjs';
import { localDate } from '../../config.mjs';

export const layerIcons = { events: CalendarDays, deadlines: Flag, scheduled: Clock };
const layerNames = { events: 'Event', deadlines: 'Deadline', scheduled: 'Scheduled' };

function entryTime(entry) {
  if (!entry.time) return entry.type === 'scheduled' ? 'All day' : layerNames[entry.type];
  const end = entry.type === 'events' ? entry.record.data?.end : null;
  return (
    clockLabel(entry.time) +
    (end && localDate(end) && Date.parse(end) > Date.parse(entry.time)
      ? ' – ' + (localDate(end) !== entry.day ? localDate(end) + ' ' : '') + clockLabel(end)
      : '')
  );
}

export function CalendarEntry({ entry, onOpen, detailed = false, timeline = false }) {
  const Glyph = layerIcons[entry.type];
  return (
    <button
      type="button"
      className={'calendar-entry calendar-' + entry.type + (timeline ? ' timeline-entry' : '')}
      title={layerNames[entry.type] + ': ' + entry.record.title}
      onClick={() => onOpen(entry.record.kind, entry.record)}
    >
      <Glyph size={13} aria-hidden="true" />
      <span>{entry.record.title}</span>
      {(detailed || timeline) && <small>{entryTime(entry)}</small>}
    </button>
  );
}
