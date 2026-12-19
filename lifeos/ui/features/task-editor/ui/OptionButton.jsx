import React, { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { mountAnchoredPopover } from '../../../shared/ui/anchored-popover.mjs';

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
    let cleanup;
    const update = () => {
      cleanup?.();
      cleanup = media?.matches
        ? undefined
        : mountAnchoredPopover(button, node, { inlineFallback: true });
    };
    update();
    media?.addEventListener?.('change', update);
    return () => {
      media?.removeEventListener?.('change', update);
      cleanup?.();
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
