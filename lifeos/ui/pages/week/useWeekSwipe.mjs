import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  releaseWeekDrag,
  sampleWeekDrag,
  weekSwipeAxis,
  weekSwipeDirection,
  weekSwipeProgress,
} from './week-gestures.mjs';

const SETTLE_MS = 180;

function releaseCapture(drag) {
  if (drag?.surface.hasPointerCapture?.(drag.id)) drag.surface.releasePointerCapture(drag.id);
}

// Imperative CSSOM updates keep pointermove off React's rendering path. Only
// the two read-only previews mount at axis lock; the real agenda never clones
// its interactive rows, focus targets or dnd registrations.
export function useWeekSwipe(root, { weekKey, blocked, onPrevious, onNext }) {
  const gesture = useRef(null);
  const timer = useRef(null);
  const settling = useRef(false);
  const suppressClick = useRef(false);
  const [previewing, setPreviewing] = useState(false);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
    const drag = gesture.current;
    gesture.current = null;
    releaseCapture(drag);
    settling.current = false;
    const node = root.current;
    if (node) {
      delete node.dataset.weekSlide;
      node.style.removeProperty('--week-pan');
    }
    setPreviewing(false);
  }, [root]);

  // A header action, an external week change or a long-press drag must win
  // over a pending swipe. Reset before painting the newly committed week.
  useLayoutEffect(() => {
    reset();
  }, [weekKey, blocked, reset]);

  useLayoutEffect(() => () => clearTimeout(timer.current), []);

  const setPan = (value, phase) => {
    const node = root.current;
    if (!node) return;
    node.dataset.weekSlide = phase;
    node.style.setProperty('--week-pan', value + '%');
  };

  const finish = (direction, animated) => {
    const drag = gesture.current;
    gesture.current = null;
    releaseCapture(drag);
    suppressClick.current = true;
    const commit = () => {
      if (direction > 0) onNext();
      else if (direction < 0) onPrevious();
      else reset();
    };
    if (!animated || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      if (direction) {
        reset();
        commit();
      } else reset();
      return;
    }
    settling.current = true;
    setPan(-direction * 100, 'settling');
    timer.current = setTimeout(commit, SETTLE_MS);
  };

  const handlers = {
    onPointerDown(event) {
      if (blocked || event.pointerType !== 'touch' || !event.isPrimary) return;
      suppressClick.current = false;
      const control = event.target.closest('button, input, select, textarea, a, [contenteditable]');
      if (
        control &&
        !control.matches('.week-view-title, .week-view-empty, .week-strip-current button')
      )
        return;
      gesture.current = {
        id: event.pointerId,
        surface: event.currentTarget,
        samples: [{ x: event.clientX, time: event.timeStamp }],
        x: event.clientX,
        y: event.clientY,
        width: event.currentTarget.getBoundingClientRect().width,
        horizontal: false,
      };
    },
    onPointerMove(event) {
      const current = gesture.current;
      if (blocked || !current || current.id !== event.pointerId) return;
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      if (!current.horizontal) {
        const axis = weekSwipeAxis(dx, dy);
        if (axis === 'vertical') {
          gesture.current = null;
          return;
        }
        if (axis !== 'horizontal') return;
        // Re-grab the visible page at its rendered position, without jumping
        // to the old animation target. Taps and vertical scrolling do not stop it.
        if (settling.current) {
          const frame = current.surface.getBoundingClientRect();
          const page = current.surface.querySelector('.week-slide-current').getBoundingClientRect();
          clearTimeout(timer.current);
          settling.current = false;
          current.x -= page.left - frame.left;
        }
        current.horizontal = true;
        suppressClick.current = true;
        // Real touch pointers have implicit capture. Explicit capture also
        // keeps a horizontal drag alive outside its starting viewport.
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic pointer events do not own an active platform pointer.
        }
      }
      sampleWeekDrag(current.samples, event.clientX, event.timeStamp);
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        setPreviewing(true);
        setPan(weekSwipeProgress(event.clientX - current.x, current.width), 'dragging');
      }
    },
    onPointerUp(event) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      const dx = event.clientX - current.x;
      if (current.horizontal) {
        const velocity = sampleWeekDrag(current.samples, event.clientX, event.timeStamp);
        finish(releaseWeekDrag(dx, current.width, velocity), true);
      } else {
        gesture.current = null;
        const direction = weekSwipeDirection(dx, event.clientY - current.y);
        if (direction && !settling.current) finish(direction, false);
      }
    },
    onPointerCancel(event) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      if (current.horizontal) finish(0, true);
      else gesture.current = null;
    },
    onLostPointerCapture(event) {
      // Ignore implicit capture transferred from a date button to the viewport.
      const current = gesture.current;
      if (
        current?.id === event.pointerId &&
        current.horizontal &&
        event.target === current.surface
      ) {
        finish(0, true);
      }
    },
    onClickCapture(event) {
      if (event.detail !== 0 && (suppressClick.current || settling.current)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };

  return { previewing, handlers };
}
