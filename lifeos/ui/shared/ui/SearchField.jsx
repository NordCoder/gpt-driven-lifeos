import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';
import styles from './SearchField.module.css';

export function SearchField({ value, onChange, onSubmit, ...props }) {
  const input = useRef(null);
  function clear() {
    onChange('');
    input.current?.focus({ preventScroll: true });
  }
  return (
    <div className={styles.field}>
      <Search size={18} aria-hidden="true" />
      <input
        ref={input}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        {...props}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            event.stopPropagation();
            clear();
          } else if (event.key === 'Enter' && onSubmit) {
            event.preventDefault();
            onSubmit(event.currentTarget);
          }
        }}
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={clear}>
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
