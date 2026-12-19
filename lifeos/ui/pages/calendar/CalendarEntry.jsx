import React, { useContext } from 'react';
import { ActiveTaskWritesContext } from '../../entities/task/contexts.mjs';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { CalendarDays, Clock, Flag, GripVertical } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';
import { clockLabel } from '../../shared/lib/planning-dates.mjs';
import { localDate } from '../../config.mjs';
import { useTaskRecordDates } from '../../entities/task/useTaskRecordDates.mjs';

export const layerIcons = { events: CalendarDays, deadlines: Flag, scheduled: Clock };
const layerNames = { events: 'Event', deadlines: 'Deadline', scheduled: 'Scheduled' };

function entryTime(entry) {
  if (
    entry.type === 'events' ||
    entry.end ||
    entry.continuesFromPrevious ||
    entry.continuesIntoNext
  ) {
    if (entry.continuesFromPrevious) {
      return entry.end
        ? 'Continues until ' +
            (localDate(entry.end) !== entry.day ? '24:00' : clockLabel(entry.end))
        : 'Continues all day';
    }
    const start = clockLabel(entry.time);
    if (entry.continuesIntoNext) return start + ' – continues';
    if (entry.end) {
      return start + ' – ' + (localDate(entry.end) !== entry.day ? '24:00' : clockLabel(entry.end));
    }
    return start;
  }
  if (!entry.time) return entry.type === 'scheduled' ? 'All day' : layerNames[entry.type];
  return clockLabel(entry.time);
}

export function CalendarEntry({
  entry,
  onOpen,
  detailed = false,
  timeline = false,
  dragEnabled = false,
  busy = false,
  unconfirmed = false,
}) {
  const activeWrite = useContext(ActiveTaskWritesContext).has(entry.record.id);
  const dates = useTaskRecordDates(entry.type === 'scheduled' && entry.time ? entry.record : null);
  const overdue = dates.some((date) => date.key === 'scheduled' && date.tone === 'overdue');
  const Glyph = layerIcons[entry.type];
  const draggable = dragEnabled && entry.type === 'scheduled' && !entry.continuesFromPrevious;
  const drag = useDraggable({
    id:
      'calendar:' +
      (timeline ? 'timeline:' : detailed ? 'agenda:' : 'month:') +
      entry.day +
      ':' +
      entry.key,
    data: { record: entry.record, day: entry.day },
    disabled: !draggable || busy,
  });
  const timeLabel = timeline || detailed ? entryTime(entry) : null;
  const button = (
    <button
      type="button"
      className={'calendar-entry calendar-' + entry.type + (timeline ? ' timeline-entry' : '')}
      title={
        layerNames[entry.type] + ': ' + entry.record.title + (timeline ? ' · ' + timeLabel : '')
      }
      data-start={timeline && entry.time ? clockLabel(entry.time) : undefined}
      disabled={busy}
      aria-busy={activeWrite || undefined}
      onClick={() => onOpen(entry.record.kind, entry.record)}
    >
      {activeWrite ? <Spinner size="xs" /> : <Glyph size={13} aria-hidden="true" />}
      <span>{entry.record.title}</span>
      {(detailed || (timeline && (entry.time || entry.continuesFromPrevious))) && (
        <small className={overdue ? 'tone-overdue' : undefined}>
          {timeLabel}
          {unconfirmed && ' · Move unconfirmed'}
        </small>
      )}
    </button>
  );
  if (!draggable) return button;
  return (
    <div
      ref={drag.setNodeRef}
      className={'calendar-drag-entry' + (drag.isDragging ? ' is-dragging' : '')}
    >
      {button}
      <button
        type="button"
        ref={drag.setActivatorNodeRef}
        {...drag.attributes}
        {...drag.listeners}
        disabled={busy}
        className="calendar-drag-handle"
        aria-label={'Drag scheduled task ' + entry.record.title}
      >
        <GripVertical size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
