import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { usePagePan } from '../../shared/ui/usePagePan.mjs';
import { releaseWeekDrag, weekSwipeProgress, weekSwipeDirection } from './week-gestures.mjs';

const SETTLE_MS = 180;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// Imperative CSSOM updates keep pointermove off React's rendering path. Only
// the two read-only previews mount at axis lock; the real agenda never clones
// its interactive rows, focus targets or dnd registrations.
export function useWeekSwipe(root, { weekKey, blocked, dragging, onPrevious, onNext }) {
  const timer = useRef(null);
  const settling = useRef(false);
  const motionPreference = useRef(null);
  const [previewing, setPreviewing] = useState(false);

  const clearPreview = useCallback(() => {
    const node = root.current;
    if (node) {
      delete node.dataset.weekSlide;
      node.style.removeProperty('--week-pan');
    }
    setPreviewing(false);
  }, [root]);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
    settling.current = false;
    clearPreview();
  }, [clearPreview]);

  // A header action, an external week change or a long-press drag must win
  // over a pending swipe. Reset before painting the newly committed week.
  useLayoutEffect(() => {
    reset();
  }, [weekKey, blocked, dragging, reset]);

  useLayoutEffect(() => () => clearTimeout(timer.current), []);

  // Retain a live media query and cancel an active animation if the system
  // preference changes. Do not rely on a newly created query for every move.
  useLayoutEffect(() => {
    const query = window.matchMedia?.(REDUCED_MOTION);
    motionPreference.current = query;
    const onChange = (event) => {
      // A late media-query event must not cancel a pointer that is still held.
      // Let an already committed settlement finish on its existing timer.
      if (event.matches) clearPreview();
    };
    query?.addEventListener('change', onChange);
    return () => {
      query?.removeEventListener('change', onChange);
      motionPreference.current = null;
    };
  }, [clearPreview]);

  const prefersReducedMotion = () =>
    window.matchMedia?.(REDUCED_MOTION).matches ?? motionPreference.current?.matches ?? false;

  const setPan = (value, phase) => {
    const node = root.current;
    if (!node) return;
    node.dataset.weekSlide = phase;
    node.style.setProperty('--week-pan', value + '%');
  };

  const finish = (direction, animated) => {
    const commit = () => {
      if (direction > 0) onNext();
      else if (direction < 0) onPrevious();
      else reset();
    };
    if (!animated || prefersReducedMotion()) {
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

  const handlers = usePagePan({
    enabled: !blocked && !dragging,
    dragging,
    scrollRoot: root,
    identity: weekKey,
    settling,
    canStart(event) {
      const control = event.target.closest('button, input, select, textarea, a, [contenteditable]');
      return (
        !control ||
        control.matches('.week-view-title, .week-view-empty, .week-strip-current button')
      );
    },
    onStart(current) {
      if (settling.current) {
        const frame = current.surface.getBoundingClientRect();
        const page = current.surface.querySelector('.week-slide-current').getBoundingClientRect();
        clearTimeout(timer.current);
        settling.current = false;
        current.x -= page.left - frame.left;
      }
    },
    onMove({ dx, width }) {
      if (prefersReducedMotion()) return clearPreview();
      setPreviewing(true);
      setPan(weekSwipeProgress(dx, width), 'dragging');
    },
    onRelease({ dx, width, velocity, singleDy }) {
      if (singleDy !== null) return finish(weekSwipeDirection(dx, singleDy), false);
      finish(releaseWeekDrag(dx, width, velocity), true);
    },
    onCancel() {
      finish(0, true);
    },
  });

  return { previewing, handlers };
}
