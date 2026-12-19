import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { CompactFormSurface } from '../../shared/ui/CompactFormSurface.jsx';
import { Button } from '../../shared/ui/Button.jsx';
import styles from './HabitCountEditor.module.css';

export function HabitCountEditor({ entry, title, stale, returnFocus, onSave, onClose }) {
  const [draft, setDraft] = useState(String(entry.count));
  const value = Number(draft);
  const valid = /^\d{1,4}$/.test(draft);
  return (
    <CompactFormSurface
      title={shortDateLabel(entry.day) + ' ' + entry.day.slice(0, 4)}
      initialFocus="input"
      returnFocus={returnFocus}
      onClose={onClose}
      modal
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !stale) onSave(value);
        }}
      >
        <strong>{title}</strong>
        <div className={styles.stepper}>
          <Button
            variant="ghost"
            aria-label="Decrease count"
            disabled={stale || !valid || !value}
            onClick={() => setDraft(String(value - 1))}
          >
            <Minus size={18} aria-hidden="true" />
          </Button>
          <label>
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label="Habit count"
              aria-invalid={Boolean(draft) && !valid}
              enterKeyHint="done"
              value={draft}
              disabled={stale}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setDraft(event.target.value)}
            />
            <span> / {entry.target}</span>
          </label>
          <Button
            variant="ghost"
            aria-label="Increase count"
            disabled={stale || !valid || value >= 9999}
            onClick={() => setDraft(String(value + 1))}
          >
            <Plus size={18} aria-hidden="true" />
          </Button>
        </div>
        {stale ? (
          <span role="alert">This habit changed. Reopen the day to see the latest count.</span>
        ) : draft && !valid ? (
          <span role="alert">Enter a whole number from 0 to 9999.</span>
        ) : null}
        <footer>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || stale}>
            Save
          </Button>
        </footer>
      </form>
    </CompactFormSurface>
  );
}
