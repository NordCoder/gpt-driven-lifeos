import { placePopover } from './popover-placement.mjs';

function openTopLayer(panel) {
  if (typeof panel.showPopover !== 'function') return false;
  panel.setAttribute('popover', 'manual');
  try {
    panel.showPopover();
    return true;
  } catch {
    panel.removeAttribute('popover');
    return false;
  }
}

function outsideViewport(button, rect, bounds) {
  return (
    !button.getClientRects().length ||
    button.closest('[inert], [hidden], [aria-hidden="true"]') ||
    rect.bottom <= bounds.top ||
    rect.top >= bounds.top + bounds.height ||
    rect.right <= bounds.left ||
    rect.left >= bounds.left + bounds.width
  );
}

// In-flow Quick Add fields need the top layer to float. Portaled menus and
// fixed inspector panels can also use viewport coordinates without it.
export function mountAnchoredPopover(
  button,
  panel,
  { align = 'start', onAnchorHidden, inlineFallback = false } = {},
) {
  const doc = panel.ownerDocument;
  const view = doc.defaultView;
  const focused = doc.activeElement;
  const topLayer = openTopLayer(panel);
  if (!topLayer && inlineFallback) return;
  if (inlineFallback) {
    panel.classList.add('is-floating');
    if (panel.contains(focused)) focused.focus({ preventScroll: true });
  }
  const viewport = view.visualViewport;
  const position = () => {
    const bounds = {
      left: viewport?.offsetLeft || 0,
      top: viewport?.offsetTop || 0,
      width: viewport?.width || view.innerWidth,
      height: viewport?.height || view.innerHeight,
    };
    const anchor = button.getBoundingClientRect();
    if (onAnchorHidden && outsideViewport(button, anchor, bounds)) {
      onAnchorHidden();
      return;
    }
    panel.style.maxWidth = Math.max(1, bounds.width - 16) + 'px';
    const width = panel.offsetWidth;
    const left = align === 'end' ? anchor.right - width : anchor.left;
    const box = placePopover(
      { left, top: anchor.top, bottom: anchor.bottom },
      { width, height: panel.scrollHeight + 2 },
      bounds,
    );
    panel.toggleAttribute('data-above', box.top < anchor.top);
    Object.assign(panel.style, {
      left: box.left + 'px',
      top: box.top + 'px',
      maxHeight: box.maxHeight + 'px',
    });
  };

  position();
  // Changing max-height may resize the observed panel when the list flips
  // above its trigger. Never write layout inside the ResizeObserver callback.
  let frame = null;
  const schedule = () => {
    if (frame !== null) return;
    frame = view.requestAnimationFrame(() => {
      frame = null;
      position();
    });
  };
  const observer = view.ResizeObserver ? new view.ResizeObserver(schedule) : null;
  observer?.observe(panel);
  observer?.observe(button);
  // A disclosure can become inert without changing its descendants' size.
  const visibility =
    onAnchorHidden && view.MutationObserver ? new view.MutationObserver(position) : null;
  if (visibility) {
    for (let ancestor = button; ancestor; ancestor = ancestor.parentElement) {
      visibility.observe(ancestor, {
        attributes: true,
        attributeFilter: ['inert', 'hidden', 'aria-hidden'],
      });
    }
  }
  view.addEventListener('resize', position);
  view.addEventListener('scroll', position, true);
  viewport?.addEventListener('resize', position);
  viewport?.addEventListener('scroll', position);
  return () => {
    if (frame !== null) view.cancelAnimationFrame(frame);
    observer?.disconnect();
    visibility?.disconnect();
    view.removeEventListener('resize', position);
    view.removeEventListener('scroll', position, true);
    viewport?.removeEventListener('resize', position);
    viewport?.removeEventListener('scroll', position);
    const active = doc.activeElement;
    if (topLayer && panel.matches(':popover-open')) panel.hidePopover();
    panel.removeAttribute('popover');
    panel.removeAttribute('data-above');
    if (inlineFallback) {
      panel.classList.remove('is-floating');
      panel.removeAttribute('style');
      if (panel.contains(active)) active.focus({ preventScroll: true });
    }
  };
}
