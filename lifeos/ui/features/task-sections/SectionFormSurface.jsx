import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { SheetGrabber } from '../../shared/ui/SheetGrabber.jsx';

export function SectionFormSurface({
  title,
  blocked,
  onClose,
  returnFocus,
  children,
  modal = false,
}) {
  const panel = useRef(null);
  const close = () => {
    if (!blocked) onClose();
  };
  const mobile = useMobileSheet(panel, {
    onEscape: close,
    initialFocus: 'input:not(:disabled), button:not(:disabled)',
    returnFocus,
    desktop: modal,
  });
  if (!mobile && !modal) return children;
  return createPortal(
    <div
      className={'modal-backdrop' + (mobile ? ' section-sheet-backdrop' : '')}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        ref={panel}
        className={mobile ? 'section-mobile-sheet' : 'editor-modal section-create-dialog'}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        {mobile && <SheetGrabber panel={panel} disabled={blocked} onDismiss={close} />}
        <h3>{title}</h3>
        {children}
      </section>
    </div>,
    document.body,
  );
}
