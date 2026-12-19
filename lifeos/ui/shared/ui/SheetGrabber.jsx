import React, { useEffect, useRef } from 'react';
import { locksSheetDrag, sheetDragOffset, shouldDismissSheet } from './sheet-gesture.mjs';

function resetGesture(gesture) {
  const current = gesture.current;
  gesture.current = null;
  if (!current) return;
  const { node, translate, priority } = current;
  node.classList.remove('is-sheet-dragging');
  if (translate) node.style.setProperty('translate', translate, priority);
  else node.style.removeProperty('translate');
}

// One captured pointer owns the drag on touch, mouse and pen. The grip's
// touch-action: none keeps this gesture independent of content scrolling.
export function SheetGrabber({ panel, onDismiss, disabled = false }) {
  const gesture = useRef(null);

  useEffect(() => () => resetGesture(gesture), []);
  useEffect(() => {
    if (disabled) resetGesture(gesture);
  }, [disabled]);

  function begin(event) {
    if (disabled || !panel.current || !event.isPrimary || event.button !== 0 || gesture.current)
      return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    event.preventDefault();
    const node = panel.current;
    gesture.current = {
      id: event.pointerId,
      locked: false,
      x: event.clientX,
      y: event.clientY,
      node,
      translate: node.style.getPropertyValue('translate'),
      priority: node.style.getPropertyPriority('translate'),
    };
    node.classList.add('is-sheet-dragging');
  }

  function move(event) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId || disabled) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    current.locked ||= locksSheetDrag(dx, dy);
    current.node.style.setProperty(
      'translate',
      '0 ' + sheetDragOffset(dx, dy, current.locked) + 'px',
    );
  }

  function finish(event) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    const dismiss =
      !disabled &&
      shouldDismissSheet(event.clientX - current.x, event.clientY - current.y, current.locked);
    resetGesture(gesture);
    if (dismiss) onDismiss?.();
  }

  function cancel(event) {
    if (gesture.current?.id === event.pointerId) resetGesture(gesture);
  }

  return (
    <div
      className="mobile-task-grabber-area"
      aria-hidden="true"
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mobile-task-grabber" />
    </div>
  );
}
