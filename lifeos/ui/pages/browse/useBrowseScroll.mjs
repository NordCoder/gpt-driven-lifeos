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
    let last = clampBrowseScroll(target.current, root.scrollHeight, root.clientHeight);
    root.scrollTop = last;
    const remember = () => {
      last = Math.max(0, root.scrollTop);
      savedScroll = last;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
      // The next route may already have shortened the document. Use the last
      // observed Browse offset instead of reading the new route's scrollTop.
      savedScroll = last;
    };
  }, [ready]);
}
