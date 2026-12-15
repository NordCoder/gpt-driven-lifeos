import React, { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { placePopover } from './popover-placement.mjs';

export const MobileTaskOptions = createContext(null);

export function OptionButton({
  id,
  prefix = 'quick-add',
  label,
  value,
  tone,
  icon: Icon,
  activeOption,
  setActiveOption,
  customHeading = false,
  children,
}) {
  const mobile = useContext(MobileTaskOptions);
  const mobileEnabled = Boolean(mobile);
  const host = mobile?.host;
  const open = activeOption === id;
  const anchor = useRef(null);
  const panel = useRef(null);
  const panelId = prefix + '-' + id + '-popover';

  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    if (mobileEnabled) {
      const done = panel.current.querySelector(
        '[data-temporal-confirm], .mobile-option-heading button',
      );
      if (done?.getClientRects().length) done.focus({ preventScroll: true });
      return;
    }
    const node = panel.current;
    const button = anchor.current;
    const media = window.matchMedia?.('(max-width: 760px)');
    let floating = false;
    const stopFloating = () => {
      if (!floating) return;
      const focused = document.activeElement;
      if (node.matches(':popover-open')) node.hidePopover();
      node.removeAttribute('popover');
      node.classList.remove('is-floating');
      node.removeAttribute('style');
      floating = false;
      if (node.contains(focused)) focused.focus({ preventScroll: true });
    };
    const update = () => {
      if (media?.matches || typeof node.showPopover !== 'function') {
        stopFloating();
        return;
      }
      if (!floating) {
        const focused = document.activeElement;
        node.setAttribute('popover', 'manual');
        node.classList.add('is-floating');
        try {
          node.showPopover();
          floating = true;
        } catch {
          node.removeAttribute('popover');
          node.classList.remove('is-floating');
          return;
        }
        if (node.contains(focused)) focused.focus({ preventScroll: true });
      }
      const viewport = window.visualViewport;
      const bounds = {
        left: viewport?.offsetLeft || 0,
        top: viewport?.offsetTop || 0,
        width: viewport?.width || window.innerWidth,
        height: viewport?.height || window.innerHeight,
      };
      node.style.maxWidth = Math.max(1, bounds.width - 16) + 'px';
      const box = placePopover(
        button.getBoundingClientRect(),
        {
          width: node.offsetWidth,
          height: node.scrollHeight + 2,
        },
        bounds,
      );
      Object.assign(node.style, {
        left: box.left + 'px',
        top: box.top + 'px',
        maxHeight: box.maxHeight + 'px',
      });
    };
    update();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(node);
    media?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      observer?.disconnect();
      media?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      stopFloating();
    };
  }, [open, mobileEnabled, host]);

  const content = open && (
    <div
      ref={panel}
      id={panelId}
      className={'quick-add-popover quick-add-popover-' + id}
      role="group"
      aria-label={label}
    >
      {!customHeading && (
        <div className="mobile-option-heading">
          <strong>{label}</strong>
          <button
            type="button"
            className="ghost-button"
            aria-label={'Close ' + label + ' options'}
            onClick={() => {
              if (mobile?.onDone) mobile.onDone();
              else {
                setActiveOption(null);
                if (mobileEnabled)
                  requestAnimationFrame(() => anchor.current?.focus({ preventScroll: true }));
                else anchor.current?.focus();
              }
            }}
          >
            Done
          </button>
        </div>
      )}
      {children}
    </div>
  );

  return (
    <div className="quick-add-option" data-task-option={id} data-tone={tone}>
      <button
        ref={anchor}
        type="button"
        className={'quick-add-tool' + (open ? ' is-open' : '') + (value ? ' has-value' : '')}
        aria-label={label}
        title={value ? label + ': ' + value : label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (mobileEnabled) document.activeElement?.blur();
          setActiveOption(open ? null : id);
        }}
      >
        <Icon size={16} aria-hidden="true" />
        <span className="mobile-option-label">{label}</span>
        {value && <span className="quick-add-tool-value">{value}</span>}
      </button>
      {mobileEnabled ? (host && content ? createPortal(content, host) : null) : content}
    </div>
  );
}
