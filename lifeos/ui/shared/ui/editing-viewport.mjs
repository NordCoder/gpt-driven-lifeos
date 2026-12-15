// Measure actual occlusion in CSS pixels, not an inferred keyboard model.
// Pinch zoom is not keyboard appearance.
export function editingViewport({ layoutHeight, height, offsetTop, scale }) {
  if (
    ![layoutHeight, height, offsetTop, scale].every(Number.isFinite) ||
    layoutHeight <= 0 ||
    height <= 0 ||
    Math.abs(scale - 1) > 0.02
  )
    return null;
  const top = Math.max(0, Math.min(offsetTop, layoutHeight));
  const visibleHeight = Math.min(height, layoutHeight - top);
  if (visibleHeight <= 0) return null;
  return {
    top,
    height: visibleHeight,
    bottom: top + visibleHeight,
    occluded: layoutHeight - height >= 80,
  };
}

export function visibleEditingHeight(viewport, top) {
  if (!viewport?.occluded || !Number.isFinite(top)) return null;
  return Math.max(0, Math.floor(viewport.bottom - Math.max(0, top)));
}

export function editingViewportSnapshot(viewport, layoutHeight) {
  return editingViewport({
    layoutHeight,
    height: viewport.height,
    offsetTop: viewport.offsetTop,
    scale: viewport.scale,
  });
}

// Keyboard resizing can clip a field that was visible when it received focus.
// Move only the nearest scrollable panel, leaving the page and selection alone.
export function revealEditingField(root) {
  const field = root.ownerDocument.activeElement;
  if (!root.contains(field) || !field.matches('input, textarea, select')) return;
  for (let panel = field.parentElement; panel; panel = panel.parentElement) {
    if (
      panel.scrollHeight > panel.clientHeight &&
      ['auto', 'scroll'].includes(getComputedStyle(panel).overflowY)
    ) {
      const bounds = panel.getBoundingClientRect();
      const rect = field.getBoundingClientRect();
      const inset = Math.min(8, Math.max(0, (bounds.height - rect.height) / 2));
      if (rect.height > bounds.height) return;
      if (rect.bottom > bounds.bottom - inset)
        panel.scrollTop += rect.bottom - bounds.bottom + inset;
      else if (rect.top < bounds.top + inset) panel.scrollTop -= bounds.top - rect.top + inset;
    }
    if (panel === root) break;
  }
}
