import { useLayoutEffect, useRef } from 'react';
import { clampBrowseScroll } from './browse-preferences.mjs';

// Per-tab, in-memory only. Do not retain records or write a scroll position to disk.
let savedScroll = 0;

export function useBrowseScroll(ready) {
  const target = useRef(savedScroll);
  useLayoutEffect(() => {
    if (!ready) return;
    const root = document.scrollingElement;
    if (!root) return;
    let last = target.current;
    const restore = () => {
      last = clampBrowseScroll(target.current, root.scrollHeight, root.clientHeight);
      root.scrollTop = last;
    };
    restore();
    // Hash navigation can restore browser history scroll after the layout effect.
    // Finish restoration before the next paint, then track actual user scrolling.
    const frame = requestAnimationFrame(() => {
      restore();
      window.addEventListener('scroll', remember, { passive: true });
    });
    function remember() {
      last = Math.max(0, root.scrollTop);
      savedScroll = last;
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', remember);
      // The next route may already have shortened the document. Use the last
      // observed Browse offset instead of reading the new route's scrollTop.
      savedScroll = last;
    };
  }, [ready]);
}
