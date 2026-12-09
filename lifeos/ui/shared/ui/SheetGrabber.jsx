import React, { useEffect, useRef } from 'react';
import { sheetDragOffset, shouldDismissSheet } from './sheet-gesture.mjs';

// Touch events retain their original target on iOS even when a finger leaves
// the grabber. Mouse/pen use pointer capture; never process a touch twice.
export function SheetGrabber({ panel, onDismiss, disabled = false }) {
  const gesture = useRef(null);
  function reset() {
    const current = gesture.current;
    gesture.current = null;
    if (!current) return;
    current.node.classList.remove('is-sheet-dragging');
    if (current.translate) current.node.style.setProperty('translate', current.translate);
    else current.node.style.removeProperty('translate');
  }

  useEffect(
    () => () => {
      const current = gesture.current;
      if (!current) return;
      current.node.classList.remove('is-sheet-dragging');
      if (current.translate) current.node.style.setProperty('translate', current.translate);
      else current.node.style.removeProperty('translate');
    },
    [],
  );

  useEffect(() => {
    if (disabled) reset();
  }, [disabled]);

  function begin(type, id, x, y) {
    if (disabled || !panel.current) return;
    reset();
    const node = panel.current;
    gesture.current = { type, id, x, y, node, translate: node.style.getPropertyValue('translate') };
    node.classList.add('is-sheet-dragging');
  }

  function move(type, id, x, y) {
    const current = gesture.current;
    if (!current || current.type !== type || current.id !== id || disabled) return;
    current.node.style.setProperty(
      'translate',
      '0 ' + sheetDragOffset(x - current.x, y - current.y) + 'px',
    );
  }

  function finish(type, id, x, y) {
    const current = gesture.current;
    if (!current || current.type !== type || current.id !== id) return;
    const dismiss = !disabled && shouldDismissSheet(x - current.x, y - current.y);
    reset();
    if (dismiss) onDismiss?.();
  }

  return (
    <div
      className="mobile-task-grabber-area"
      aria-hidden="true"
      onTouchStart={(event) => {
        if (event.touches.length !== 1) return reset();
        const touch = event.touches[0];
        begin('touch', touch.identifier, touch.clientX, touch.clientY);
      }}
      onTouchMove={(event) => {
        if (event.touches.length !== 1) return reset();
        const touch = event.touches[0];
        move('touch', touch.identifier, touch.clientX, touch.clientY);
      }}
      onTouchEnd={(event) => {
        const touch = Array.from(event.changedTouches).find(
          (item) => item.identifier === gesture.current?.id,
        );
        if (touch) {
          const current = gesture.current;
          if (
            current?.type === 'touch' &&
            !disabled &&
            shouldDismissSheet(touch.clientX - current.x, touch.clientY - current.y)
          ) {
            event.preventDefault();
          }
          finish('touch', touch.identifier, touch.clientX, touch.clientY);
        }
      }}
      onTouchCancel={reset}
      onPointerDown={(event) => {
        if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return;
        begin('pointer', event.pointerId, event.clientX, event.clientY);
        if (gesture.current) {
          try {
            event.currentTarget.setPointerCapture?.(event.pointerId);
          } catch {
            reset();
          }
        }
      }}
      onPointerMove={(event) => move('pointer', event.pointerId, event.clientX, event.clientY)}
      onPointerUp={(event) => finish('pointer', event.pointerId, event.clientX, event.clientY)}
      onPointerCancel={(event) => {
        if (gesture.current?.type === 'pointer' && gesture.current.id === event.pointerId) reset();
      }}
      onLostPointerCapture={(event) => {
        if (gesture.current?.type === 'pointer' && gesture.current.id === event.pointerId) reset();
      }}
    >
      <div className="mobile-task-grabber" />
    </div>
  );
}
