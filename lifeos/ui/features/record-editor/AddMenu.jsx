import React, { useRef } from 'react';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';

const options = [
  ['Task', 'Task', 'A focused item with a date, status, labels and subtasks.'],
  ['Capture', 'Inbox', 'A thought to process later.'],
  ['Event', 'Event', 'A time-bound item for your calendar.'],
  ['JournalEntry', 'Journal entry', 'A note or reflection.'],
  ['Project', 'Project', 'A container for related tasks.'],
  ['Goal', 'Goal', 'A desired result that projects can help achieve.'],
  ['Expense', 'Expense', 'A manual money entry.'],
  ['Area', 'Area', 'A lasting part of your life, such as study or finance.'],
  ['Collection', 'Collection', 'A custom table for structured information.'],
  ['WorkspacePage', 'Page', 'A configurable dashboard built from your records.'],
];

export function AddMenu({ onSelect, onClose }) {
  const panel = useRef(null);
  const mobile = useMobileSheet(panel, { onEscape: onClose });
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={panel}
        className="add-menu"
        role="dialog"
        aria-modal={mobile || undefined}
        aria-label="Add record"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <span className="kicker">CREATE</span>
        <h2>What would you like to add?</h2>
        <div className="add-options">
          {options.map(([kind, title, detail]) => (
            <button key={kind} onClick={() => onSelect(kind)}>
              <span className="add-option-icon">+</span>
              <span>
                <b>{title}</b>
                <small>{detail}</small>
              </span>
              <strong>↗</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
