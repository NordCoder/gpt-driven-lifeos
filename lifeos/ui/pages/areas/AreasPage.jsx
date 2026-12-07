import React from 'react';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { statusText } from '../../entities/record/presentation.mjs';

export function AreasPage({ areas, onOpen, onAdd }) {
  return (
    <section className="collection-view">
      <div className="view-toolbar">
        <div>
          <span className="kicker">AREAS</span>
          <h2>{areas.length} areas</h2>
        </div>
        <button className="add" onClick={() => onAdd('Area')}>
          <span>+</span> New area
        </button>
      </div>
      {areas.length ? (
        <div className="collection-grid">
          {areas.map((area) => (
            <button
              className="collection-card area-card"
              key={area.id}
              onClick={() => onOpen('Area', area)}
            >
              <span className="collection-icon">◫</span>
              <b>{area.title}</b>
              <small>{statusText(area.data?.status || 'active')} · Open area ↗</small>
            </button>
          ))}
        </div>
      ) : (
        <Empty
          title="Shape your workspace"
          detail="Areas keep long-running parts of life together."
          onAdd={() => onAdd('Area')}
        />
      )}
    </section>
  );
}
