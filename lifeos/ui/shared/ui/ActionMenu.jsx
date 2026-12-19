import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, Ellipsis } from 'lucide-react';
import { Spinner } from './Spinner.jsx';
import { NativeActionMenu, usesNativeActionMenu } from './NativeActionMenu.jsx';
import { placePopover } from '../../features/task-editor/ui/popover-placement.mjs';

// Flat actions remain compatible with existing task/section menus. A
// submenu replaces the current panel instead of opening a second portal.
export function ActionMenu(props) {
  return usesNativeActionMenu() ? (
    <NativeActionMenu {...props} />
  ) : (
    <PopoverActionMenu {...props} />
  );
}

export function PopoverActionMenu({
  label,
  actions,
  disabled = false,
  variant,
  busy = false,
  triggerIcon: TriggerIcon = Ellipsis,
  triggerContent,
  closeOnSelect = true,
}) {
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState([]);
  const returnFocus = useRef(null);
  const root = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const panelId = useId();
  const visible = open && !disabled;
  const system = variant === 'system';
  let items = actions;
  for (const name of path) {
    items = items.find((item) => item.label === name)?.children || [];
  }

  function close() {
    setOpen(false);
    setPath([]);
    returnFocus.current = null;
  }

  function back() {
    returnFocus.current = path.at(-1);
    setPath((current) => current.slice(0, -1));
  }

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setPath([]);
    }
  }, [disabled]);

  useLayoutEffect(() => {
    if (!visible || !panel.current) return;
    const node = panel.current;
    const button = trigger.current;
    // The portal is also the fallback for browsers without the Popover API.
    let topLayer = false;
    if (typeof node.showPopover === 'function') {
      node.setAttribute('popover', 'manual');
      try {
        node.showPopover();
        topLayer = true;
      } catch {
        node.removeAttribute('popover');
      }
    }
    const update = () => {
      const viewport = window.visualViewport;
      const bounds = {
        left: viewport?.offsetLeft || 0,
        top: viewport?.offsetTop || 0,
        width: viewport?.width || window.innerWidth,
        height: viewport?.height || window.innerHeight,
      };
      const anchor = button.getBoundingClientRect();
      if (
        !button.getClientRects().length ||
        button.closest('[inert], [hidden], [aria-hidden="true"]') ||
        anchor.bottom <= bounds.top ||
        anchor.top >= bounds.top + bounds.height ||
        anchor.right <= bounds.left ||
        anchor.left >= bounds.left + bounds.width
      ) {
        setOpen(false);
        setPath([]);
        return;
      }
      // Right-align to the trigger where possible; clamp/flip at viewport edges.
      node.style.maxWidth = Math.max(1, bounds.width - 16) + 'px';
      const box = placePopover(
        { left: anchor.right - node.offsetWidth, top: anchor.top, bottom: anchor.bottom },
        { width: node.offsetWidth, height: node.scrollHeight + 2 },
        bounds,
      );
      node.toggleAttribute('data-above', box.top < anchor.top);
      Object.assign(node.style, {
        left: box.left + 'px',
        top: box.top + 'px',
        maxHeight: box.maxHeight + 'px',
      });
    };
    update();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(node);
    observer?.observe(button);
    // A disclosure can become inert without changing its descendants' size.
    // The portaled panel must close even when the anchor is still mounted.
    const visibilityObserver =
      typeof MutationObserver === 'function' ? new MutationObserver(update) : null;
    for (let ancestor = button; ancestor; ancestor = ancestor.parentElement) {
      visibilityObserver?.observe(ancestor, {
        attributes: true,
        attributeFilter: ['inert', 'hidden', 'aria-hidden'],
      });
    }
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      observer?.disconnect();
      visibilityObserver?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      if (topLayer && node.matches(':popover-open')) node.hidePopover();
      node.removeAttribute('popover');
    };
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible) return;
    const buttons = [...(panel.current?.querySelectorAll('button:not(:disabled)') || [])];
    const target = buttons.find((button) => button.dataset.menuItem === returnFocus.current);
    const selected = buttons.find((button) => button.getAttribute('aria-pressed') === 'true');
    const focused = target || selected || buttons[0];
    focused?.focus({ preventScroll: true });
    if (focused && panel.current && panel.current.scrollHeight > panel.current.clientHeight) {
      panel.current.scrollTop = Math.max(
        0,
        focused.offsetTop - (panel.current.clientHeight - focused.offsetHeight) / 2,
      );
    }
    returnFocus.current = null;
  }, [visible, path]);

  useEffect(() => {
    if (!visible) return;
    const inside = (target) => root.current?.contains(target) || panel.current?.contains(target);
    const onOutside = (event) => {
      if (!inside(event.target)) {
        setOpen(false);
        setPath([]);
      }
    };
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        setOpen(false);
        setPath([]);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('focusin', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('focusin', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [visible]);

  return (
    <div className={'action-menu' + (system ? ' system-action-menu' : '')} ref={root}>
      <button
        ref={trigger}
        type="button"
        className="action-menu-trigger ghost-button"
        aria-label={label}
        title={label}
        aria-expanded={visible}
        aria-controls={visible ? panelId : undefined}
        disabled={disabled}
        aria-busy={busy || undefined}
        onClick={() => {
          if (visible) close();
          else {
            setPath([]);
            setOpen(true);
          }
        }}
      >
        {busy ? <Spinner /> : (triggerContent ?? <TriggerIcon size={18} aria-hidden="true" />)}
      </button>
      {visible &&
        createPortal(
          <div
            ref={panel}
            id={panelId}
            className={'action-menu-panel is-viewport-menu' + (system ? ' system-menu-panel' : '')}
            role="group"
            aria-label={path.at(-1) || label}
            onKeyDown={(event) => {
              // A portaled menu must not send Tab to the end of the document.
              // Restore the logical anchor before native sequential navigation.
              if (event.key === 'Tab') {
                close();
                trigger.current?.focus({ preventScroll: true });
                return;
              }
              if (path.length && ['Escape', 'ArrowLeft'].includes(event.key)) {
                event.preventDefault();
                event.stopPropagation();
                back();
                return;
              }
              if (event.key === 'ArrowRight' && document.activeElement?.dataset.submenu) {
                event.preventDefault();
                document.activeElement.click();
                return;
              }
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
              const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled)')];
              if (!buttons.length) return;
              event.preventDefault();
              const index = buttons.indexOf(document.activeElement);
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                      buttons.length;
              buttons[next].focus();
            }}
          >
            {path.length > 0 && (
              <button type="button" className="system-menu-back" onClick={back}>
                <ChevronLeft size={17} aria-hidden="true" />
                <span>{path.at(-1)}</span>
              </button>
            )}
            {items.map((item) => {
              const {
                label: title,
                onSelect,
                disabled: unavailable,
                children,
                selected,
                icon: Icon,
              } = item;
              return (
                <button
                  type="button"
                  key={title}
                  data-menu-item={title}
                  data-submenu={children ? 'true' : undefined}
                  disabled={unavailable}
                  aria-pressed={typeof selected === 'boolean' ? selected : undefined}
                  className={item.separatorBefore ? 'system-menu-separated' : undefined}
                  onClick={(event) => {
                    if (children) {
                      setPath((current) => [...current, title]);
                      return;
                    }
                    if (closeOnSelect) {
                      close();
                      trigger.current?.focus({ preventScroll: true });
                    }
                    onSelect?.(trigger.current, event);
                  }}
                >
                  {Icon && <Icon size={17} aria-hidden="true" />}
                  {system ? (
                    <span className="system-menu-copy">
                      <span>{title}</span>
                      {item.detail && <small aria-hidden="true">{item.detail}</small>}
                    </span>
                  ) : (
                    title
                  )}
                  {children && (
                    <ChevronRight className="system-menu-trailing" size={16} aria-hidden="true" />
                  )}
                  {selected === true && (
                    <Check className="system-menu-trailing" size={17} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
