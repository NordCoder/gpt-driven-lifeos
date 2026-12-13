import { useEffect } from 'react';
import { visibleNotesHeight } from './markdown-commands.mjs';

export function useNotesViewport(root) {
  useEffect(() => {
    const node = root.current;
    const viewport = window.visualViewport;
    if (!node || !viewport) return;
    let frame = 0;
    function measure() {
      frame = 0;
      const height = visibleNotesHeight({
        layoutHeight: Math.max(document.documentElement.clientHeight, window.innerHeight),
        height: viewport.height,
        offsetTop: viewport.offsetTop,
        scale: viewport.scale,
        top: node.getBoundingClientRect().top,
      });
      if (height === null) node.style.removeProperty('--notes-visible-height');
      else node.style.setProperty('--notes-visible-height', height + 'px');
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      node.style.removeProperty('--notes-visible-height');
    };
  }, [root]);
}
