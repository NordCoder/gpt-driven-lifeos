import React from 'react';
import { taskDurationLabel } from '../../../entities/task/presentation.mjs';
import styles from './DurationPicker.module.css';

export function DurationPicker({ minutes, onChange, invalid }) {
  return (
    <div className={styles.picker}>
      <div className={styles.choices}>
        {[15, 30, 45, 60, 90, 120].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={Number(minutes) === value}
            onClick={() => onChange(String(value))}
          >
            {taskDurationLabel(value)}
          </button>
        ))}
      </div>
      <label className={styles.custom}>
        Minutes
        <input
          type="text"
          inputMode="numeric"
          value={minutes}
          placeholder="Custom"
          aria-invalid={invalid}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {invalid && <small role="alert">Use 1–10,080 whole minutes.</small>}
      <button type="button" className={styles.clear} onClick={() => onChange('')}>
        No duration
      </button>
    </div>
  );
}
