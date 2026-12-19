import React from 'react';
import styles from './SegmentedControl.module.css';

// A group of mutually exclusive buttons. Preserve native keyboard activation
// and announce the selected value even when an option has its own icon.
export function SegmentedControl({
  label,
  value,
  options,
  onChange,
  disabled = false,
  className = '',
}) {
  const selected = options.findIndex(([id]) => id === value);
  return (
    <div
      role="group"
      aria-label={label}
      className={styles.group + ' ' + className}
      style={{ '--segments': options.length, '--selected': selected }}
    >
      {options.map(([id, title]) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
        >
          {title}
        </button>
      ))}
    </div>
  );
}
