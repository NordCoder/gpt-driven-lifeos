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
