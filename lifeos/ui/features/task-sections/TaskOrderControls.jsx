import React from 'react';
import { useDraggable, useDroppable, pointerWithin, rectIntersection } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { touchTaskDragProps, usesTouchTaskDrag } from './task-drag.mjs';

export function orderCollision(args) {
  const hits = pointerWithin(args);
  const nested = hits.find(
    (hit) => String(hit.id).startsWith('inside:') && hit.id !== 'inside:' + args.active.id,
  );
  if (nested) return [nested];
  const candidates = hits.length ? hits : rectIntersection(args);
  const row = candidates.find(
    (hit) => String(hit.id).startsWith('before:') && hit.id !== 'before:' + args.active.id,
  );
  if (row) return [row];
  if (hits.some((hit) => hit.id === 'before:' + args.active.id)) return [];
  return candidates.filter((hit) => String(hit.id).startsWith('section:'));
}

export function SectionDrop({ section, enabled, children }) {
  const drop = useDroppable({
    id: 'section:' + section.key,
    disabled: !enabled,
    data: { section: section.key, before: null },
  });
  return (
    <section
      ref={drop.setNodeRef}
      className={'task-section' + (drop.isOver ? ' is-order-target' : '')}
      data-section-key={section.key}
    >
      {children}
    </section>
  );
}

export function OrderRoot({ record, section, disabled, children }) {
  const drag = useDraggable({ id: record.id, disabled });
  const touch = usesTouchTaskDrag();
  const inside = useDroppable({
    id: 'inside:' + record.id,
    disabled,
    data: { section: section.key, inside: record.id },
  });
  const drop = useDroppable({
    id: 'before:' + record.id,
    disabled,
    data: { section: section.key, before: record.id },
  });
  return (
    <div
      ref={drop.setNodeRef}
      className={'task-order-root' + (drop.isOver && !drag.isDragging ? ' is-order-before' : '')}
    >
      <span
        ref={inside.setNodeRef}
        className={'task-nest-target' + (inside.isOver ? ' active' : '')}
        aria-hidden="true"
      >
        {inside.isOver ? '↳ Subtask' : null}
      </span>
      <div
        ref={drag.setNodeRef}
        className={
          'task-order-body' +
          (drag.isDragging ? ' is-order-dragging' : '') +
          (touch && !disabled ? ' is-touch-order' : '')
        }
        {...(touch ? touchTaskDragProps(drag, record.id, { disabled }) : {})}
      >
        {!touch && (
          <button
            type="button"
            className="task-order-handle"
            ref={drag.setActivatorNodeRef}
            disabled={disabled}
            {...drag.attributes}
            {...drag.listeners}
            aria-label={'Drag ' + record.title}
          >
            <GripVertical size={14} aria-hidden="true" />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
