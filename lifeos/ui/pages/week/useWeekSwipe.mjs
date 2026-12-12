import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { weekSwipeAxis, weekSwipeDirection, weekSwipeProgress } from './week-gestures.mjs';

const SETTLE_MS = 180;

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
    gesture.current = null;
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
    gesture.current = null;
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
      if (blocked || settling.current || event.pointerType !== 'touch' || !event.isPrimary)
        return;
      suppressClick.current = false;
      const control = event.target.closest('button, input, select, textarea, a, [contenteditable]');
      if (
        control &&
        !control.matches('.week-view-title, .week-strip-current button')
      )
        return;
      gesture.current = {
        id: event.pointerId,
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
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        setPreviewing(true);
        setPan(weekSwipeProgress(dx, current.width), 'dragging');
      }
    },
    onPointerUp(event) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      gesture.current = null;
      const direction = weekSwipeDirection(event.clientX - current.x, event.clientY - current.y);
      if (direction || current.horizontal) finish(direction, current.horizontal);
    },
    onPointerCancel(event) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      gesture.current = null;
      if (current.horizontal) finish(0, true);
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
