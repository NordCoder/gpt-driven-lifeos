import React, { useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import styles from './Parameters.module.css';

// A single editor below the chips keeps native pickers inside the sheet's
// scroll and focus boundaries, even while the software keyboard is open.
export function Parameters({ items }) {
  const [selected, select] = useState(null);
  const trigger = useRef(null);
  const id = useId();
  const current = items.find((item) => item.label === selected);
  function close() {
    select(null);
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div
      className={styles.parameters}
      onKeyDown={(event) => {
        if (!current || event.nativeEvent.isComposing) return;
        if (
          event.key === 'Escape' ||
          (event.key === 'Enter' &&
            event.target.matches('input:not([type=checkbox])') &&
            !event.metaKey &&
            !event.ctrlKey)
        ) {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className={styles.tools}>
        {items.map(({ label, icon: Icon, value }) => (
          <button
            type="button"
            className={styles.chip}
            key={label}
            aria-label={label}
            title={value || label}
            aria-expanded={selected === label}
            aria-controls={selected === label ? id : undefined}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              select(selected === label ? null : label);
            }}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{value || label}</span>
          </button>
        ))}
      </div>
      {current && (
        <div
          className={styles.panel}
          id={id}
          role="group"
          aria-label={current.label}
          key={current.label}
        >
          <div className={styles.heading}>
            {current.label}
            <button type="button" aria-label={'Done with ' + current.label} onClick={close}>
              <Check size={18} />
            </button>
          </div>
          {current.render(close)}
        </div>
      )}
    </div>
  );
}

export function ChoiceList({ options, value, onSelect }) {
  return (
    <div className={styles.choices}>
      {options.map(([key, label]) => (
        <button type="button" key={key} aria-pressed={key === value} onClick={() => onSelect(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function FieldCaption({ icon: Icon, children }) {
  return (
    <span className={styles.caption}>
      <Icon size={15} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

// Keep the real control mounted so native validation, VoiceOver and iOS
// pickers stay attached to the same field while the chip is expanded.
export function NativeParameter({ label, icon: Icon, value, children }) {
  const multiline = children.type === 'textarea';
  // Keep the row open after blur so a pointer-down on Save still lands on Save.
  const [opened, setOpened] = useState(false);
  const picker =
    children.type === 'select' || ['date', 'datetime-local', 'time'].includes(children.props.type);
  return (
    <label
      className={
        'native-parameter' +
        (picker ? ' is-picker' : multiline ? ' is-multiline' : '') +
        (opened ? ' is-open' : '')
      }
      onFocus={multiline ? () => setOpened(true) : undefined}
      title={label}
    >
      <span aria-hidden="true">
        <Icon aria-hidden="true" size={16} />
        <span>{value || label}</span>
      </span>
      {React.cloneElement(children, { 'aria-label': children.props['aria-label'] || label })}
    </label>
  );
}

// Resolve the displayed option from the same native select that owns
// keyboard navigation and form submission.
export function ChoiceParameter({ icon, children, label }) {
  const field = children.props;
  const selected = React.Children.toArray(field.children).find(
    (option) => String(option.props?.value) === String(field.value),
  );
  const text = selected?.props['data-caption'] ?? selected?.props.children;
  const display = field.value && typeof text === 'string' ? text : label;
  return (
    <NativeParameter label={field['aria-label'] || label} icon={icon} value={display}>
      {children}
    </NativeParameter>
  );
}
