import React, { useId, useLayoutEffect } from 'react';
import { X } from 'lucide-react';
import styles from './NotesWorkspace.module.css';

export function NoteDetailsPanel({ dialogRef, title, onClose, children }) {
  const label = useId();
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [dialogRef]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.detailsPanel}
      aria-labelledby={label}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.detailsHeading}>
        <h2 id={label}>{title}</h2>
        <button
          type="button"
          className="ghost-button"
          aria-label="Close note panel"
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className={styles.detailsBody}>{children}</div>
    </dialog>
  );
}
