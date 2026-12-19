import { useLayoutEffect, useRef } from 'react';
import { mobileNavigation } from '../navigation.mjs';

export function clampScroll(position, scrollHeight, viewportHeight) {
  if (!Number.isFinite(position)) return 0;
  return Math.max(0, Math.min(position, Math.max(0, scrollHeight - viewportHeight)));
}

// Remember only the five main tabs for the lifetime of this workspace.
// A transient search filter has different rows and must not overwrite the tab's place.
export function useWorkspaceScroll(active, ready, filtered) {
  const positions = useRef(new Map());
  const rememberTab = ready && !filtered && mobileNavigation.some(([id]) => id === active);

  useLayoutEffect(() => {
    if (!('scrollRestoration' in window.history)) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.scrollingElement;
    if (!root) return;
    if (!rememberTab) {
      root.scrollTop = 0;
      return;
    }

    const saved = positions.current;
    const top = saved.get(active) ?? 0;
    root.scrollTop = top ? clampScroll(top, root.scrollHeight, root.clientHeight) : 0;
    // The next view can shorten the document before teardown. Remember the
    // last observed position instead of measuring the outgoing view on unmount.
    const remember = () => saved.set(active, Math.max(0, root.scrollTop));
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [active, rememberTab]);
}

export function scrollToStart() {
  const smooth = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
  window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
}
