import React from 'react';

export function EmptyState({
  title = 'Nothing here yet',
  detail = 'Create a record to start building this space.',
  onAdd,
}) {
  return (
    <div className="empty-view">
      <h2>{title}</h2>
      <p>{detail}</p>
      {onAdd && (
        <button className="add" onClick={onAdd}>
          <span>+</span> Create record
        </button>
      )}
    </div>
  );
}
