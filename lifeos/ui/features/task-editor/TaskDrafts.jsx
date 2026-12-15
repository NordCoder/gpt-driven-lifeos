import React, { useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { closedTaskDrafts } from './model/draft-store.mjs';
import styles from './TaskDrafts.module.css';

export function TaskDrafts({ onResume, onClose }) {
  const panel = useRef(null);
  useMobileSheet(panel, { desktop: true, onEscape: onClose });
  const [drafts, setDrafts] = useState(() => [...closedTaskDrafts.values()].reverse());
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={'add-menu ' + styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label="Task drafts"
        tabIndex={-1}
        ref={panel}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          <X size={20} />
        </button>
        <h2>Task drafts</h2>
        <p>{drafts.length ? 'Available until this tab reloads.' : 'No drafts in this tab.'}</p>
        {drafts.map((draft) => {
          const { title, description, files } = draft.snapshot;
          const name = title.trim() || description.trim() || files[0].name;
          return (
            <div key={draft.id} className={styles.row}>
              <button type="button" onClick={() => onResume(draft)}>
                {name}
              </button>
              <button
                type="button"
                aria-label={'Delete draft ' + name}
                onClick={() => {
                  closedTaskDrafts.delete(draft.id);
                  setDrafts((previous) => previous.filter((item) => item.id !== draft.id));
                }}
              >
                <Trash2 size={17} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
