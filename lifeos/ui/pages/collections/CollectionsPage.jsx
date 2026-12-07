import React from 'react';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';

export function CollectionsPage({ collections, onOpen, onAdd }) {
  return (
    <section className="collection-view">
      <div className="view-toolbar">
        <div>
          <span className="kicker">CUSTOM TABLES</span>
          <h2>{collections.length} collections</h2>
        </div>
        <button className="add" onClick={() => onAdd('Collection')}>
          <span>+</span> New collection
        </button>
      </div>
      {collections.length ? (
        <div className="collection-grid">
          {collections.map((collection) => (
            <button
              className="collection-card"
              key={collection.id}
              onClick={() => onOpen('Collection', collection)}
            >
              <span className="collection-icon">▦</span>
              <b>{collection.title}</b>
              <small>{collection.data?.fields?.length || 0} fields · Open table ↗</small>
            </button>
          ))}
        </div>
      ) : (
        <Empty
          title="Make a table your own"
          detail="Create a collection for anything you want to track."
          onAdd={() => onAdd('Collection')}
        />
      )}
    </section>
  );
}
