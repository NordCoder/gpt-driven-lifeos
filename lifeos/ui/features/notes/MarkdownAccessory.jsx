import React from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Code2,
  Heading2,
  Italic,
  Keyboard,
  Link,
  List,
  ListTodo,
  Paperclip,
  Quote,
  Redo2,
  Tag,
  Undo2,
} from 'lucide-react';
import styles from './NotesWorkspace.module.css';

const commands = [
  ['undo', 'Undo', Undo2],
  ['redo', 'Redo', Redo2],
  ['task', 'Checklist', ListTodo],
  ['wiki', 'Wiki link', Link],
  ['tag', 'Tag', Tag],
  ['attachment', 'Insert attachment', Paperclip],
  ['heading', 'Heading', Heading2],
  ['bold', 'Bold', Bold],
  ['italic', 'Italic', Italic],
  ['bullet', 'Bullet list', List],
  ['quote', 'Quote', Quote],
  ['code', 'Code', Code2],
  ['keyboard', 'Hide keyboard', Keyboard],
];

export function MarkdownAccessory({ host, status, run, attachments, active, onFocusChange }) {
  if (!host || !active) return null;
  return createPortal(
    <div
      className={styles.accessory}
      role="toolbar"
      aria-label="Markdown tools"
      onFocusCapture={() => onFocusChange(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onFocusChange(false);
      }}
    >
      <div className={styles.accessoryScroll}>
        {commands
          .filter(([command]) => command !== 'attachment' || attachments)
          .map(([command, label, Icon]) => (
            <button
              key={command}
              type="button"
              aria-label={label}
              title={label}
              disabled={
                command !== 'keyboard' &&
                (status.composing ||
                  (command === 'undo' && !status.undo) ||
                  (command === 'redo' && !status.redo))
              }
              onPointerDown={(event) => {
                // Retain CodeMirror selection and iOS input focus during a tap.
                if (event.isPrimary && event.button === 0) event.preventDefault();
              }}
              onClick={() => run(command)}
            >
              <Icon size={20} aria-hidden="true" />
            </button>
          ))}
      </div>
    </div>,
    host,
  );
}
