import React from 'react';
import { Plus } from 'lucide-react';
import styles from './PageAdd.module.css';

export function PageAdd({ label, onClick, inline = false }) {
  return (
    <button
      type="button"
      className={styles.button + (inline ? ' ' + styles.inline : '')}
      data-page-add={label}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Plus size={26} aria-hidden="true" />
    </button>
  );
}
