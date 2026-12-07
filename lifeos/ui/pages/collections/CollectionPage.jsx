import React from 'react';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { display } from '../../entities/record/presentation.mjs';

export function CollectionPage({ collection, rows, onOpen, onAdd }) {
  const fields = collection?.data?.fields || [];
  return (
    <section className="collection-detail">
      <div className="view-toolbar">
        <div>
          <span className="kicker">COLLECTION</span>
          <h2>{collection?.title || 'Table'}</h2>
          <p className="view-description">
            {collection?.data?.description || `${rows.length} rows · ${fields.length} fields`}
          </p>
        </div>
        <button className="add" onClick={() => onAdd('CollectionRecord')}>
          <span>+</span> New row
        </button>
      </div>
      {rows.length ? (
        <div className="records-table">
          <div
            className="table-head"
            style={{
              gridTemplateColumns: `minmax(180px,1.3fr) repeat(${fields.length},minmax(100px,1fr)) 42px`,
            }}
          >
            <span>Record</span>
            {fields.map((field) => (
              <span key={field.key}>{field.label || field.key}</span>
            ))}
            <span />
          </div>
          {rows.map((row) => (
            <div
              className="record-row"
              key={row.id}
              style={{
                gridTemplateColumns: `minmax(180px,1.3fr) repeat(${fields.length},minmax(100px,1fr)) 42px`,
              }}
            >
              <button className="record-title" onClick={() => onOpen('CollectionRecord', row)}>
                <b>{row.title}</b>
                <small>{row.id}</small>
              </button>
              {fields.map((field) => (
                <span className="collection-field" key={field.key}>
                  <span className="collection-field-label">{field.label || field.key}</span>
                  <span
                    className={
                      field.type === 'status'
                        ? 'subject-state ' +
                          (row.data?.[field.key] === 'Закрыт'
                            ? 'closed'
                            : row.data?.[field.key] === 'В процессе'
                              ? 'progress'
                              : '')
                        : 'record-detail'
                    }
                  >
                    {display(row.data?.[field.key])}
                  </span>
                </span>
              ))}
              <button
                className="row-arrow"
                aria-label={`Open ${row.title}`}
                onClick={() => onOpen('CollectionRecord', row)}
              >
                ↗
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="This table is empty"
          detail="Add the first row to start using your collection."
          onAdd={() => onAdd('CollectionRecord')}
        />
      )}
    </section>
  );
}
