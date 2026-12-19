import React from 'react';
import { Archive, CircleAlert, CircleCheck } from 'lucide-react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import styles from './TaskUndo.module.css';

export function TaskUndo({ undo, onUndo }) {
  const archived = undo.op === 'restore';
  const saving = undo.phase === 'saving';
  const unknown = undo.phase === 'unknown';
  const Icon = unknown ? CircleAlert : archived ? Archive : CircleCheck;
  return (
    <div className={styles.row}>
      <Icon className={styles.mark} size={19} aria-hidden="true" />
      <span className={styles.receipt}>
        {!unknown && <span>{archived ? 'Task archived' : 'Task completed'}</span>}
        <span className={styles.subject} dir="auto">
          “{undo.title}”
        </span>
      </span>
      <button
        type="button"
        title={'Undo ' + (archived ? 'archive' : 'completion') + ' of ' + undo.title}
        disabled={saving}
        aria-busy={saving || undefined}
        onClick={onUndo}
      >
        <BusyContent busy={saving}>{unknown ? 'Retry undo' : 'Undo'}</BusyContent>
      </button>
    </div>
  );
}
