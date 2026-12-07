import React from 'react';
import { Button } from './Button.jsx';
import { root } from './EmptyState.module.css';

export function EmptyState({
  title = 'Nothing here yet',
  detail = 'Create a record to start building this space.',
  onAdd,
}) {
  return (
    <div className={`empty-view ${root}`}>
      <h2>{title}</h2>
      <p>{detail}</p>
      {onAdd && (
        <Button onClick={onAdd}>
          <span>+</span> Create record
        </Button>
      )}
    </div>
  );
}
