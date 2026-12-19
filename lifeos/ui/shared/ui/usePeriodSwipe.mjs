import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { usePagePan } from './usePagePan.mjs';
import { releaseSwipe, swipeProgress, singleSwipeDirection } from './page-pan.mjs';

const SETTLE_MS = 180;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const prefersReducedMotion = () => window.matchMedia?.(REDUCED_MOTION).matches ?? false;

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
  const reducedMotion = useRef(false);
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

  // Read the current setting at the start and end of each gesture. Between
  // those points the listener handles changes, including while a finger rests.
  useLayoutEffect(() => {
    const query = window.matchMedia?.(REDUCED_MOTION);
    const onChange = () => {
      reducedMotion.current = prefersReducedMotion();
      // Keep pointer ownership and the commit timer even if previews disappear.
      if (reducedMotion.current) clearPreview();
    };
    query?.addEventListener('change', onChange);
    return () => query?.removeEventListener('change', onChange);
  }, [clearPreview]);

  const setPan = (value, phase) => {
    const node = root.current;
    if (!node) return;
    if (node.dataset[phaseKey] !== phase) {
      node.dataset[phaseKey] = phase;
      if (phase === 'dragging') setPreviewing(true);
    }
    const offset = value + '%';
    if (node.style.getPropertyValue('--period-pan') !== offset)
      node.style.setProperty('--period-pan', offset);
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
      reducedMotion.current = prefersReducedMotion();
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
      if (reducedMotion.current) return;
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
