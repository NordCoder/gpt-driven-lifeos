import React, { useEffect, useState } from 'react';
import { Archive, CircleAlert, CircleCheck } from 'lucide-react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import styles from './TaskUndo.module.css';

export function TaskUndo({ undo, onUndo, onExpire }) {
  const [focused, setFocused] = useState(false);
  const [pointing, setPointing] = useState(false);
  // Only an available receipt can time out. Give the user a fresh interval
  // after switching back to this app or moving off the action.
  useEffect(() => {
    if (undo.phase !== 'available' || focused || pointing) return;
    let timer;
    function resume() {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => onExpire(undo), 8000);
    }
    resume();
    document.addEventListener('visibilitychange', resume);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [undo, onExpire, focused, pointing]);

  const archived = undo.op === 'restore';
  const saving = undo.phase === 'saving';
  const unknown = undo.phase === 'unknown';
  const Icon = unknown ? CircleAlert : archived ? Archive : CircleCheck;
  return (
    <div
      className={styles.row}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPointerEnter={() => setPointing(true)}
      onPointerLeave={() => setPointing(false)}
      onPointerCancel={() => setPointing(false)}
    >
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
