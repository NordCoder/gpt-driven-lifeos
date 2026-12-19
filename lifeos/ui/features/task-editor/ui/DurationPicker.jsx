import React, { useState } from 'react';
import { localDate } from '../../../config.mjs';
import {
  clockLabel,
  endAfterMinutes,
  minutesToEndTime,
  shortDateLabel,
} from '../../../shared/lib/planning-dates.mjs';
import { taskDurationLabel } from '../../../entities/task/presentation.mjs';
import styles from './DurationPicker.module.css';

export function DurationPicker({ start, minutes, onChange, invalid }) {
  const [timeError, setTimeError] = useState(false);
  const end = invalid ? null : endAfterMinutes(start, Number(minutes));
  const clock = end ? clockLabel(end) : '';
  const endDay = end && localDate(end) !== localDate(start) ? shortDateLabel(localDate(end)) : '';
  // A time-only control cannot round-trip multi-day intervals or the second
  // occurrence of an ambiguous clock time. Keep minutes editable in those cases.
  const showEndOnly = end && minutesToEndTime(start, clock) !== Number(minutes);

  function choose(value) {
    setTimeError(false);
    onChange(value);
  }

  function chooseTime(value) {
    if (!value) return choose('');
    const next = minutesToEndTime(start, value);
    if (!next) return setTimeError(true);
    choose(String(next));
  }

  return (
    <div className={styles.picker}>
      <div className={styles.choices}>
        {[15, 30, 45, 60, 90, 120].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={Number(minutes) === value}
            onClick={() => choose(String(value))}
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
          onChange={(event) => choose(event.target.value)}
        />
      </label>
      {invalid && <small role="alert">Use 1–10,080 whole minutes.</small>}
      {start && (
        <label className={styles.custom}>
          <span>
            Ends at
            {endDay && <span className={styles.day}>{endDay}</span>}
          </span>
          {showEndOnly ? (
            <time dateTime={end}>{clock}</time>
          ) : (
            <input
              type="time"
              aria-label="Ends at"
              value={clock}
              onChange={(event) => chooseTime(event.target.value)}
            />
          )}
        </label>
      )}
      {timeError && (
        <small role="alert">That time does not exist on this date. Duration unchanged.</small>
      )}
      <button type="button" className={styles.clear} onClick={() => choose('')}>
        No duration
      </button>
    </div>
  );
}
