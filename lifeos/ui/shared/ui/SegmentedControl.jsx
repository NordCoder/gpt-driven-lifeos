import React from 'react';
import { useSegmentPan } from './useSegmentPan.mjs';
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
  const { rail, preview, handlers } = useSegmentPan(options, value, onChange, disabled);

  function navigate(event, index) {
    if (
      disabled ||
      event.defaultPrevented ||
      event.nativeEvent?.isComposing ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const count = options.length;
    let next;
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + count - 1) % count;
        break;
      case 'ArrowRight':
        next = (index + 1) % count;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next !== selected) onChange(options[next][0]);
    rail.current?.children[next]?.focus({ preventScroll: true, focusVisible: true });
  }

  return (
    <div
      ref={rail}
      {...handlers}
      role="group"
      data-preview={preview}
      aria-label={label}
      className={styles.group + ' ' + className}
      style={{ '--segments': options.length, '--selected': selected }}
    >
      {options.map(([id, title], index) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={id === value}
          tabIndex={index === Math.max(0, selected) ? 0 : -1}
          data-highlight={index === (preview ?? selected) || undefined}
          onKeyDown={(event) => navigate(event, index)}
          onClick={() => onChange(id)}
        >
          {title}
        </button>
      ))}
    </div>
  );
}
