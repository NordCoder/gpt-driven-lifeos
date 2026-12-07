import { useEffect, useRef, useState } from 'react';

const media = '(max-width: 760px)';
const focusable =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]';

export function useMobileSheet(
  panel,
  { onEscape, initialFocus = 'button', enabled = true, desktop = false } = {},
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
  useEffect(() => {
    if ((!mobile && !desktop) || !enabled || !panel.current) return;
    const node = panel.current;
    const previous = document.activeElement;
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
        (element) => element.getClientRects().length && !element.closest('[inert]'),
      );
    if (!node.contains(previous)) (node.querySelector(initialFocus) || node).focus();
    const keydown = (event) => {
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
      if (previous?.isConnected && !node.contains(previous)) previous.focus();
      else if (
        !document.activeElement ||
        document.activeElement === document.body ||
        node.contains(document.activeElement)
      )
        document.querySelector('.mobile-add')?.focus();
    };
  }, [mobile, desktop, enabled, panel, initialFocus]);
  return mobile;
}
