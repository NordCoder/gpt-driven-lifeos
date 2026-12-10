import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';

export function SpaceLinks({ title, records, onOpen, onAdd }) {
  return (
    <section className="space-links">
      <div className="space-links-heading">
        <h3>{title}</h3>
        <button className="ghost-button" onClick={onAdd}>
          <Icon name="plus" /> Add
        </button>
      </div>
      {records.map((record) => (
        <button
          key={record.id}
          className="workspace-search-result space-link"
          onClick={() => onOpen(record.kind, record)}
        >
          <RecordAppearance record={record} fallback={record.kind.toLowerCase() + 's'} />
          <span>{record.title}</span>
          <Icon name="chevron-right" />
        </button>
      ))}
      {!records.length && <p className="workspace-search-count">None yet</p>}
    </section>
  );
}
