import React, { useEffect, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';

export function ActionMenu({ label, actions, disabled = false }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const visible = open && !disabled;

  useEffect(() => {
    if (!visible) return;
    root.current?.querySelector('.action-menu-panel button:not(:disabled)')?.focus();
    const onPointer = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [visible]);

  return (
    <div className="action-menu" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="action-menu-trigger ghost-button"
        aria-label={label}
        title={label}
        aria-expanded={visible}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {visible && (
        <div className="action-menu-panel" role="group" aria-label={label}>
          {actions.map(({ label: title, onSelect, disabled }) => (
            <button
              type="button"
              key={title}
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
                onSelect();
              }}
            >
              {title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
