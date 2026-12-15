import { useEffect } from 'react';
import {
  editingViewportSnapshot,
  revealEditingField,
  visibleEditingHeight,
} from '../../shared/ui/editing-viewport.mjs';

export function useNotesViewport(root) {
  useEffect(() => {
    const node = root.current;
    const viewport = window.visualViewport;
    if (!node || !viewport) return;
    let frame = 0;
    function measure() {
      frame = 0;
      const geometry = editingViewportSnapshot(
        viewport,
        Math.max(document.documentElement.clientHeight, window.innerHeight),
      );
      const height = visibleEditingHeight(geometry, node.getBoundingClientRect().top);
      if (height === null) {
        node.style.removeProperty('--notes-visible-height');
        node.removeAttribute('data-viewport-occluded');
      } else {
        const resized = node.style.getPropertyValue('--notes-visible-height') !== height + 'px';
        node.style.setProperty('--notes-visible-height', height + 'px');
        node.setAttribute('data-viewport-occluded', 'true');
        if (resized) revealEditingField(node);
      }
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
      node.removeAttribute('data-viewport-occluded');
    };
  }, [root]);
}
