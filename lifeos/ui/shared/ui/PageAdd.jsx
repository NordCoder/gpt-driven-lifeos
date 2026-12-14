import React from 'react';
import { Plus } from 'lucide-react';
import styles from './PageAdd.module.css';

export function PageAdd({ label, onClick }) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Plus size={26} aria-hidden="true" />
    </button>
  );
}
