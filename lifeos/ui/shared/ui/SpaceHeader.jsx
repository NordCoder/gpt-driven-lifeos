import React from 'react';
import { Pencil } from 'lucide-react';
import { Button } from './Button.jsx';

// The shell owns the page title. This row contains only page metadata and actions.
export function SpaceHeader({ kind, record, onEdit, description, actions, children }) {
  const detail = description ?? record?.data?.description;
  return (
    <div className="space-header">
      <div className="space-header-copy">
        {detail && <p className="space-description">{detail}</p>}
        {children}
      </div>
      <div className="space-header-actions">
        {actions}
        {record && onEdit && (
          <Button variant="ghost" onClick={() => onEdit(record)}>
            <Pencil size={15} aria-hidden="true" /> Edit {kind.toLowerCase()}
          </Button>
        )}
      </div>
    </div>
  );
}
