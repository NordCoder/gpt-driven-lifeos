import React from 'react';
import { useDroppable } from '@dnd-kit/core';

export function CalendarDayTarget({ day, className = '', children }) {
  const drop = useDroppable({ id: 'calendar-day:' + day, data: { day } });
  return (
    <div
      ref={drop.setNodeRef}
      className={className + (drop.isOver ? ' calendar-drop-target' : '')}
      data-calendar-day={day}
    >
      {children}
    </div>
  );
}
