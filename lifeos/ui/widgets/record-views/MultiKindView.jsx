import React from 'react';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { summary } from '../../entities/record/presentation.mjs';

export function MultiKindView({ kinds, records, onOpen, onAdd, query = '', title, partial }) {
  const incomplete = kinds.some((kind) => partial?.[kind]);
  const rows = kinds
    .flatMap((kind) => (records[kind] || []).map((record) => ({ ...record, displayKind: kind })))
    .filter(
      (record) =>
        record.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ||
        Object.values(record.data || {}).some((value) =>
          String(value).toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        ),
    );
  return (
    <section className="data-view">
      <div className="view-toolbar">
        <div>
          <h2 className="list-summary">
            {rows.length}
            {incomplete ? '+' : ''} records
          </h2>
        </div>
        {onAdd && (
          <div className="toolbar-actions">
            {kinds.map((kind) => (
              <button key={kind} className="add" onClick={() => onAdd(kind)}>
                <span>+</span> New {kindLabels[kind]?.replace(/s$/, '').toLowerCase() || 'record'}
              </button>
            ))}
          </div>
        )}
      </div>
      {incomplete && <p className="warning">Only the first 250 records per type are loaded.</p>}
      {rows.length ? (
        <div className="records-table">
          <div className="table-head">
            <span>Record</span>
            <span>Type</span>
            <span>Details</span>
            <span />
          </div>
          {rows.map((record) => (
            <div className="record-row" key={record.id}>
              <button className="record-title" onClick={() => onOpen(record.displayKind, record)}>
                <b>{record.title}</b>
              </button>
              <span className="pill">{kindLabels[record.displayKind] || record.displayKind}</span>
              <span className="record-detail">{summary(record, record.displayKind)}</span>
              <button
                className="row-arrow"
                aria-label={`Open ${record.title}`}
                onClick={() => onOpen(record.displayKind, record)}
              >
                ↗
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title={incomplete ? 'No matching loaded records' : `No ${title.toLowerCase()} yet`}
          detail={
            onAdd
              ? 'Create a record to start building this space.'
              : 'Integration records will appear here.'
          }
          onAdd={onAdd ? () => onAdd(kinds[0]) : undefined}
        />
      )}
    </section>
  );
}
