import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';

export function SpaceLinks({ title, records, onOpen, onAdd }) {
  return (
    <section className="space-links browse-list">
      <div className="browse-group-heading">
        <h3>{title}</h3>
        <button className="browse-group-add" aria-label={'Add to ' + title} onClick={onAdd}>
          <Icon name="plus" />
        </button>
      </div>
      <div className="browse-card">
        {records.map((record) => (
          <button
            key={record.id}
            className="browse-row"
            onClick={() => onOpen(record.kind, record)}
          >
            <span className="browse-icon">
              <RecordAppearance record={record} fallback={record.kind.toLowerCase() + 's'} />
            </span>
            <span className="browse-row-label">{record.title}</span>
            <Icon name="chevron-right" />
          </button>
        ))}
        {!records.length && <p className="browse-empty">None yet</p>}
      </div>
    </section>
  );
}
