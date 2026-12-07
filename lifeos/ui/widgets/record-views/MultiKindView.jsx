import React from 'react';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { summary } from '../../entities/record/presentation.mjs';

export function MultiKindView({ kinds, records, onOpen, onAdd, query, title }) {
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
          <span className="kicker">{title.toUpperCase()}</span>
          <h2>{rows.length} records</h2>
        </div>
        <button className="add" onClick={() => onAdd(kinds[0])}>
          <span>+</span> New record
        </button>
      </div>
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
                <small>{record.id}</small>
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
          title={`No ${title.toLowerCase()} yet`}
          detail="Create a record to start building this space."
          onAdd={() => onAdd(kinds[0])}
        />
      )}
    </section>
  );
}
