import { useLayoutEffect } from 'react';
import { usePagePan } from '../../shared/ui/usePagePan.mjs';

export function useExplorerPan(root, { enabled, open, onOpen, identity }) {
  useLayoutEffect(() => {
    const node = root.current;
    return () => {
      if (!node) return;
      delete node.dataset.drawerPan;
      node.style.removeProperty('--drawer-offset');
    };
  }, [root, enabled, identity]);
  function finish(next) {
    const node = root.current;
    if (!node) return;
    if (next && node.contains(document.activeElement)) document.activeElement.blur();
    delete node.dataset.drawerPan;
    node.style.removeProperty('--drawer-offset');
    onOpen(next);
  }
  return usePagePan({
    identity,
    scrollRoot: root,
    enabled,
    canStart(event) {
      // Preserve Safari history at the edge, selection, links, scrollable
      // Markdown and long presses used to move files.
      if (event.clientX < 20 || event.clientX > window.innerWidth - 20) return false;
      if (
        event.target.closest(
          'form,input,textarea,select,a,button:not([data-note-open],[data-folder-open]),pre,table,[role=dialog]',
        )
      )
        return false;
      if (event.target.closest('[contenteditable]') && event.clientX > 64) return false;
      return !window.getSelection()?.toString();
    },
    onStart(drag, dx) {
      if (dx > 0 === open) return false;
      if (open && drag.surface.querySelector('[data-dragging]')) return false;
      const node = root.current;
      node.dataset.drawerPan = 'true';
      drag.width = node.querySelector('#notes-file-explorer').getBoundingClientRect().width;
    },
    onMove({ dx, width }) {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const offset = Math.min(width, Math.max(0, (open ? width : 0) + dx));
      root.current.style.setProperty('--drawer-offset', offset + 'px');
    },
    onCancel() {
      finish(open);
    },
    onRelease({ dx, width, velocity }) {
      const travel = (open ? -1 : 1) * (dx + Math.max(-80, Math.min(80, velocity * 100)));
      finish(Math.abs(dx) >= 30 && travel > width * 0.32 ? !open : open);
    },
  });
}
