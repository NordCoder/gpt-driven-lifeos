import { useLayoutEffect, useRef, useState } from 'react';
import { usePagePan } from './usePagePan.mjs';

// Both the navigation bar and segmented controls have equal-width buttons.
// Keep selection, accessibility state and history intact until release.
function segmentAt(rail, count, { x, y }) {
  const box = rail.getBoundingClientRect();
  const inset = rail.firstElementChild.offsetLeft;
  if (x < box.left || x > box.right || y < box.top || y > box.bottom || !box.width) return null;
  const cell = (box.width - 2 * inset) / count;
  return Math.max(0, Math.min(count - 1, (x - box.left - inset) / cell - 0.5));
}

export function useSegmentPan(options, value, onChange, disabled = false) {
  const count = options.length;
  const enabled = !disabled && count > 1;
  const rail = useRef(null);
  const [preview, setPreview] = useState(null);
  useLayoutEffect(() => setPreview(null), [value, count, enabled]);
  const handlers = usePagePan({
    identity: value,
    enabled,
    scrollRoot: rail,
    canStart: (event) => event.clientX >= 20 && event.clientX <= window.innerWidth - 20,
    onMove(point) {
      const index = segmentAt(rail.current, count, point);
      if (index !== null) rail.current.style.setProperty('--segment-track', String(index));
      setPreview(index === null ? null : Math.round(index));
    },
    onRelease(point) {
      const index = segmentAt(rail.current, count, point);
      setPreview(null);
      if (index === null) return;
      const [id] = options[Math.round(index)];
      if (id !== value) onChange(id);
    },
    onCancel: () => setPreview(null),
  });
  return { rail, preview, handlers };
}
