import { useLayoutEffect, useRef } from 'react';
import { useDrag } from '@use-gesture/react';
import { panAxis, samplePan } from './page-pan.mjs';

// Keep native vertical scrolling, text selection and taps until horizontal
// intent is clear. From then on the same surface owns the gesture.
export function usePagePan({
  enabled,
  identity,
  canStart,
  onStart,
  onMove,
  onRelease,
  onCancel,
  settling,
  scrollRoot,
  dragging,
}) {
  const active = useRef(null);
  const consumed = useRef(false);
  useLayoutEffect(() => {
    active.current = null;
    consumed.current = false;
  }, [enabled, identity]);
  useLayoutEffect(() => {
    const node = scrollRoot?.current;
    if (!node) return;
    // Pointer capture alone cannot stop native scrolling from cancelling a
    // horizontal drag that locked before the browser chose a scroll axis.
    // A long-press drag also needs native scrolling suppressed until drop.
    function keepGesture(event) {
      if ((active.current?.locked || dragging) && event.touches.length === 1 && event.cancelable)
        event.preventDefault();
    }
    node.addEventListener('touchmove', keepGesture, { passive: false });
    return () => node.removeEventListener('touchmove', keepGesture);
  }, [scrollRoot, dragging]);
  function cancel() {
    const drag = active.current;
    active.current = null;
    if (drag?.locked) onCancel();
  }
  const bind = useDrag(
    ({ first, last, event, currentTarget, touches, cancel: stopDrag, canceled }) => {
      if (canceled) return;
      if (first) {
        consumed.current = false;
        if (!enabled || event.pointerType !== 'touch' || !event.isPrimary || !canStart(event))
          return;
        active.current = {
          stopDrag,
          surface: currentTarget,
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          width: currentTarget.getBoundingClientRect().width,
          locked: false,
          samples: [{ x: event.clientX, time: event.timeStamp }],
        };
        return;
      }
      const drag = active.current;
      if (!drag || drag.id !== event.pointerId) return;
      if (!enabled || touches > 1 || event.type === 'pointercancel') return cancel();
      const dx = event.clientX - drag.x,
        dy = event.clientY - drag.y;
      const single = !drag.locked && last;
      if (!drag.locked) {
        const axis = panAxis(dx, dy);
        if (axis === 'vertical' || (last && !axis)) return cancel();
        if (!axis) return;
        if (onStart?.(drag, dx) === false) return cancel();
        consumed.current = true;
        drag.locked = true;
        try {
          drag.surface.setPointerCapture(drag.id);
        } catch {
          // A pointer may have already been released before the first move.
        }
      }
      const velocity = samplePan(drag.samples, event.clientX, event.timeStamp);
      const point = {
        x: event.clientX,
        y: event.clientY,
        dx: event.clientX - drag.x,
        width: drag.width,
      };
      if (last) {
        active.current = null;
        onRelease({ ...point, velocity, singleDy: single ? dy : null });
      } else onMove(point);
    },
    { enabled, pointer: { capture: false, buttons: -1, keys: false }, threshold: 0 },
  );
  return {
    ...bind(),
    onPointerDownCapture(event) {
      if (!event.isPrimary) cancel();
    },
    onLostPointerCapture(event) {
      const drag = active.current;
      if (drag?.id === event.pointerId && event.target === drag.surface) {
        drag.stopDrag();
        cancel();
      }
    },
    onClickCapture(event) {
      if (event.detail !== 0 && (consumed.current || settling?.current)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
