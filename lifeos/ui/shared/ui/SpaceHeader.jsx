import React from 'react';
import { Pencil } from 'lucide-react';

export function SpaceHeader({ kind, record, onEdit, children }) {
  return (
    <header className="space-header">
      <div className="space-header-copy">
        <p className="space-eyebrow">{kind}</p>
        <h2>{record?.title || kind}</h2>
        {record?.data?.description && (
          <p className="space-description">{record.data.description}</p>
        )}
        {children}
      </div>
      {record && onEdit && (
        <button className="ghost-button" type="button" onClick={() => onEdit(record)}>
          <Pencil size={15} aria-hidden="true" /> Edit {kind.toLowerCase()}
        </button>
      )}
    </header>
  );
}
