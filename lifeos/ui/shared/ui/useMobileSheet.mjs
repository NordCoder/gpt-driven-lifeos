import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { editingViewportSnapshot, revealEditingField } from './editing-viewport.mjs';

const media = '(max-width: 760px)';
const focusable =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]';

// Restore only owned CSSOM properties. Reassigning a serialized style
// attribute is an inline-style CSP violation in WebKit.
function preserveProperties(element, names) {
  const values = names.map((name) => [
    name,
    element.style.getPropertyValue(name),
    element.style.getPropertyPriority(name),
  ]);
  return () => {
    for (const [name, value, priority] of values) {
      if (value) element.style.setProperty(name, value, priority);
      else element.style.removeProperty(name);
    }
  };
}

export function useMobileSheet(
  panel,
  { onEscape, initialFocus = 'button', returnFocus, enabled = true, desktop = false } = {},
) {
  const [mobile, setMobile] = useState(() => window.matchMedia?.(media).matches ?? false);
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  }, [onEscape]);
  useEffect(() => {
    const query = window.matchMedia?.(media);
    if (!query) return;
    const change = () => setMobile(query.matches);
    query.addEventListener?.('change', change);
    return () => query.removeEventListener?.('change', change);
  }, []);
  const active = enabled && (mobile || desktop);
  // Geometry changes must not restart the dialog's focus lifetime.
  useLayoutEffect(() => {
    if (!active || !panel.current) return;
    const node = panel.current;
    const compact =
      node.matches(
        '.mobile-task-composer, .mobile-task-view:not(.desktop-task-view), .section-mobile-sheet',
      ) ||
      (mobile && node.classList.contains('record-composer'));
    if (!mobile && !compact) return;
    const backdrop = node.parentElement;
    const viewport = window.visualViewport;
    // Project geometry belongs to its mobile CSS breakpoint. A viewport event
    // or React media-query update can arrive after the browser has rotated.
    const project = node.classList.contains('record-composer');
    const taskComposer = node.classList.contains('mobile-task-composer');
    const editing = project || taskComposer || node.classList.contains('section-mobile-sheet');
    const backdropProperties = project
      ? ['--project-viewport-top', '--project-viewport-height']
      : ['top', 'bottom', 'height'];
    if (taskComposer) backdropProperties.push('--editing-viewport-top');
    const panelProperty = project ? '--project-viewport-max-height' : 'max-height';
    const fitsViewport =
      backdrop?.matches('.modal-backdrop, .task-editor-backdrop, .mobile-browse-backdrop') &&
      viewport;
    const restoreBackdrop = fitsViewport ? preserveProperties(backdrop, backdropProperties) : null;
    const restorePanel = fitsViewport ? preserveProperties(node, [panelProperty]) : null;
    const reveal = () => {
      if (node.hasAttribute('data-viewport-occluded')) revealEditingField(node);
    };
    const fit = (event) => {
      if (!fitsViewport) return;
      const geometry = editing
        ? editingViewportSnapshot(
            viewport,
            Math.max(document.documentElement.clientHeight, window.innerHeight),
          )
        : null;
      if (editing && !geometry) {
        restoreBackdrop?.();
        restorePanel?.();
        node.removeAttribute('data-viewport-occluded');
        return;
      }
      const top = geometry?.top ?? viewport.offsetTop;
      const height = geometry?.height ?? viewport.height;
      if (editing) {
        node.toggleAttribute('data-viewport-occluded', geometry.occluded);
        if (taskComposer) backdrop.style.setProperty('--editing-viewport-top', top + 'px');
      }
      if (project) {
        backdrop.style.setProperty('--project-viewport-top', top + 'px');
        backdrop.style.setProperty('--project-viewport-height', height + 'px');
      } else {
        Object.assign(backdrop.style, {
          top: top + 'px',
          bottom: 'auto',
          // WebKit can paint a smaller layout viewport before delivering
          // visualViewport.resize. Keep the footer inside that first frame.
          height: editing ? `min(${height}px, 100dvh - ${top}px)` : height + 'px',
        });
      }
      const ratio = geometry?.occluded
        ? 1
        : compact
          ? height < 500
            ? 0.96
            : 0.82
          : node.classList.contains('mobile-browse')
            ? 0.86
            : 0.94;
      const style = getComputedStyle(backdrop);
      const verticalPadding =
        parseFloat(style.paddingTop || '0') + parseFloat(style.paddingBottom || '0');
      const limit = Math.max(1, Math.min(height * ratio, height - verticalPadding - 2)) + 'px';
      node.style.setProperty(panelProperty, editing ? `min(100%, ${limit})` : limit);
      if (geometry?.occluded && event?.type !== 'scroll') revealEditingField(node);
    };
    if (fitsViewport) {
      fit();
      viewport.addEventListener('resize', fit);
      viewport.addEventListener('scroll', fit);
      if (editing) {
        window.addEventListener('resize', fit);
        node.addEventListener('focusin', reveal);
      }
    }
    return () => {
      if (fitsViewport) {
        viewport.removeEventListener('resize', fit);
        viewport.removeEventListener('scroll', fit);
        if (editing) {
          window.removeEventListener('resize', fit);
          node.removeEventListener('focusin', reveal);
          node.removeAttribute('data-viewport-occluded');
        }
        restoreBackdrop?.();
        restorePanel?.();
      }
    };
  }, [active, mobile, panel]);

  useEffect(() => {
    if (!active || !panel.current) return;
    const node = panel.current;
    const previous = document.activeElement;
    // Auto-focus can run before this effect. Prefer the actual invoker when
    // a caller already knows it, rather than a field inside the new sheet.
    const restoreTarget = returnFocus?.current ?? previous;
    const background = [
      ...document.querySelectorAll(
        '.app-shell > main, .app-shell > .sidebar, .app-shell > .mobile-nav',
      ),
    ].filter((element) => !element.contains(node));
    const prior = background.map((element) => element.inert);
    background.forEach((element) => {
      element.inert = true;
    });
    document.documentElement.classList.add('mobile-sheet-open');
    const visible = () =>
      [...node.querySelectorAll(focusable)].filter(
        (element) =>
          element.getClientRects().length &&
          getComputedStyle(element).visibility !== 'hidden' &&
          !element.closest('[inert]'),
      );
    if (!node.contains(previous))
      (node.querySelector(initialFocus) || node).focus({ preventScroll: true });
    const keydown = (event) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape' && escape.current) {
        event.preventDefault();
        escape.current();
      }
      if (event.key !== 'Tab') return;
      const elements = visible();
      const first = elements[0],
        last = elements.at(-1);
      if (!first) {
        event.preventDefault();
        node.focus();
        return;
      }
      if (
        !node.contains(document.activeElement) ||
        (event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      background.forEach((element, index) => {
        element.inert = prior[index];
      });
      document.documentElement.classList.remove('mobile-sheet-open');
      // When a task editor merely becomes nonmodal at the desktop breakpoint,
      // it still owns the draft and should retain focus.
      if (node.isConnected && node.getClientRects().length && node.contains(document.activeElement))
        return;
      // A replacement editor may already have taken focus during the same commit.
      // Do not move focus back to the old opener in that handoff.
      const current = document.activeElement;
      if (current && !node.contains(current) && current.closest('[role="dialog"], dialog[open]'))
        return;
      if (
        restoreTarget?.isConnected &&
        !node.contains(restoreTarget) &&
        restoreTarget !== document.body &&
        restoreTarget.getClientRects().length &&
        !restoreTarget.closest('[inert]') &&
        !restoreTarget.disabled
      ) {
        restoreTarget.focus({ preventScroll: true });
      } else if (
        !document.activeElement ||
        document.activeElement === document.body ||
        node.contains(document.activeElement)
      ) {
        const fallback = [
          ...document.querySelectorAll(
            'button.mobile-add, .mobile-add select, .header [aria-label="Add record"]',
          ),
        ].find((element) => element.getClientRects().length && !element.closest('[inert]'));
        (fallback || document.getElementById('main-content'))?.focus({ preventScroll: true });
      }
    };
  }, [active, panel, initialFocus, returnFocus]);
  return mobile;
}
