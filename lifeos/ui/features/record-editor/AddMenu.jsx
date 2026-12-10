import React, { useRef } from 'react';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';

export const createRecordOptions = [
  ['Task', 'Task', 'A focused item with a date, status, labels and subtasks.'],
  ['Event', 'Event', 'A time-bound item for your calendar.'],
  ['JournalEntry', 'Journal entry', 'A note or reflection.'],
  ['Project', 'Project', 'A container for related tasks.'],
  ['Goal', 'Goal', 'A desired result that projects can help achieve.'],
  ['Expense', 'Expense', 'A manual expense.'],
  ['Income', 'Income', 'A manual income entry.'],
  ['Area', 'Area', 'A lasting part of your life, such as study or finance.'],
  ['Collection', 'Collection', 'A custom table for structured information.'],
  ['WorkspacePage', 'Page', 'A configurable dashboard built from your records.'],
];

export function AddMenu({ onSelect, onClose, openingPointer }) {
  const panel = useRef(null);
  useMobileSheet(panel, { desktop: true, onEscape: onClose });
  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      onClickCapture={(event) => {
        // The second tap on the opener can land on the newly mounted sheet.
        // Suppress that gesture only, never keyboard activation or other targets.
        if (
          event.detail &&
          openingPointer &&
          performance.now() - openingPointer.at < 350 &&
          Math.hypot(event.clientX - openingPointer.x, event.clientY - openingPointer.y) < 24
        ) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <div
        ref={panel}
        className="add-menu"
        role="dialog"
        aria-modal="true"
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
          {createRecordOptions.map(([kind, title, detail]) => (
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
