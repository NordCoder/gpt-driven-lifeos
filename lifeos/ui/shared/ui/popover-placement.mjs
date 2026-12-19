// Viewport-relative geometry; independent of scroll containers and transformed ancestors.
export function placePopover(anchor, panel, viewport, gap = 8) {
  const leftEdge = viewport.left + gap;
  const rightEdge = viewport.left + viewport.width - gap;
  const topEdge = viewport.top + gap;
  const bottomEdge = viewport.top + viewport.height - gap;
  const below = Math.max(0, bottomEdge - anchor.bottom - gap);
  const above = Math.max(0, anchor.top - gap - topEdge);
  const useBelow = below >= panel.height || below >= above;
  const maxHeight = Math.max(1, Math.min(bottomEdge - topEdge, useBelow ? below : above));
  const height = Math.min(panel.height, maxHeight);
  return {
    left: Math.max(leftEdge, Math.min(anchor.left, rightEdge - panel.width)),
    top: Math.max(
      topEdge,
      Math.min(bottomEdge - height, useBelow ? anchor.bottom + gap : anchor.top - gap - height),
    ),
    maxHeight,
  };
}
