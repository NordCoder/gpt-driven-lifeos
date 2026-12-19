import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { usePagePan } from './usePagePan.mjs';
import { releaseSwipe, swipeProgress, singleSwipeDirection } from './page-pan.mjs';

const SETTLE_MS = 180;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// Imperative CSSOM updates keep pointermove off React's rendering path. Only
// the two read-only previews mount at axis lock; the real agenda never clones
// its interactive rows, focus targets or dnd registrations.
export function usePeriodSwipe(
  root,
  { unit, identity, blocked, dragging, canStart, onPrevious, onNext },
) {
  const phaseKey = unit + 'Slide';
  const timer = useRef(null);
  const settling = useRef(false);
  const motionPreference = useRef(null);
  const [previewing, setPreviewing] = useState(false);

  const clearPreview = useCallback(() => {
    const node = root.current;
    if (node) {
      delete node.dataset[phaseKey];
      node.style.removeProperty('--period-pan');
    }
    setPreviewing(false);
  }, [root, phaseKey]);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
    settling.current = false;
    clearPreview();
  }, [clearPreview]);

  // A header action, an external date change or a long-press drag must win
  // over a pending swipe. Reset before painting the newly committed period.
  useLayoutEffect(() => {
    reset();
  }, [identity, blocked, dragging, reset]);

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
    node.dataset[phaseKey] = phase;
    node.style.setProperty('--period-pan', value + '%');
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
    identity,
    settling,
    canStart,
    onStart(current) {
      if (settling.current) {
        const frame = current.surface.getBoundingClientRect();
        const page = current.surface
          .querySelector('.' + unit + '-slide-current')
          .getBoundingClientRect();
        clearTimeout(timer.current);
        settling.current = false;
        current.x -= page.left - frame.left;
      }
    },
    onMove({ dx, width }) {
      if (prefersReducedMotion()) return clearPreview();
      setPreviewing(true);
      setPan(swipeProgress(dx, width), 'dragging');
    },
    onRelease({ dx, width, velocity, singleDy }) {
      if (singleDy !== null) return finish(singleSwipeDirection(dx, singleDy), false);
      finish(releaseSwipe(dx, width, velocity), true);
    },
    onCancel() {
      finish(0, true);
    },
  });

  return { previewing, handlers };
}
