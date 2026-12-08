import React, { useState } from 'react';
import { collectionRows } from './collection-model.mjs';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { Button } from '../../shared/ui/Button.jsx';
import { display } from '../../entities/record/presentation.mjs';

export function CollectionPage({ collection, rows, onOpen, onAdd, onEdit, query, partial }) {
  const fields = collection?.data?.fields || [];
  const [sortKey, setSortKey] = useState('title');
  const [descending, setDescending] = useState(false);
  const sort = fields.some((field) => field.key === sortKey) ? sortKey : 'title';
  const visible = collectionRows(rows, query, sort, descending);
  const columns = ['minmax(180px,1.3fr)', ...fields.map(() => 'minmax(100px,1fr)'), '42px'].join(
    ' ',
  );
  return (
    <section className="collection-detail">
      <SpaceHeader
        kind="Collection"
        record={collection}
        onEdit={onEdit}
        description={
          collection?.data?.description ||
          `${rows.length}${partial ? '+' : ''} rows · ${fields.length} fields`
        }
        actions={
          <Button onClick={() => onAdd('CollectionRecord')}>
            <span>+</span> New row
          </Button>
        }
      />
      <div className="collection-sort-controls">
        <label className="field-label">
          Sort by
          <select value={sort} onChange={(event) => setSortKey(event.target.value)}>
            <option value="title">Record title</option>
            {fields.map((field) => (
              <option key={field.key} value={field.key}>
                {field.label || field.key}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="ghost-button"
          onClick={() => setDescending((value) => !value)}
        >
          {descending ? 'Descending' : 'Ascending'}
        </button>
      </div>
      {partial && <p className="warning">Sorting and search cover loaded rows only.</p>}
      {visible.length ? (
        <div className="records-table">
          <div
            className="table-head"
            style={{
              gridTemplateColumns: columns,
            }}
          >
            <span>Record</span>
            {fields.map((field) => (
              <span key={field.key}>{field.label || field.key}</span>
            ))}
            <span />
          </div>
          {visible.map((row) => (
            <div
              className="record-row"
              key={row.id}
              style={{
                gridTemplateColumns: columns,
              }}
            >
              <button className="record-title" onClick={() => onOpen('CollectionRecord', row)}>
                <b>{row.title}</b>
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
          title={
            partial ? 'No matching loaded rows' : query ? 'No matching rows' : 'This table is empty'
          }
          detail={
            query || partial
              ? 'Clear the filter or refresh the table.'
              : 'Add the first row to start using your collection.'
          }
          onAdd={() => onAdd('CollectionRecord')}
        />
      )}
    </section>
  );
}
