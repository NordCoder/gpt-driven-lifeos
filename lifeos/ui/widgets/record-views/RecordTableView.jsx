import React, { useState } from 'react';
import { DirectoryList } from './DirectoryList.jsx';
import { Icon } from '../../shared/ui/Icon.jsx';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { statusText, statusClass } from '../../entities/record/presentation.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { summary } from '../../entities/record/presentation.mjs';

export function RecordTableView({
  kind,
  records,
  onOpen,
  onAdd,
  onComplete,
  query = '',
  title,
  partial,
}) {
  const [filter, setFilter] = useState('all');
  const all = (records[kind] || []).filter(
    (record) => kind !== 'Capture' || record.data.status !== 'processed',
  );
  const normalized = query.toLocaleLowerCase();
  const filtered = all.filter((record) => {
    const matches =
      record.title.toLocaleLowerCase().includes(normalized) ||
      Object.values(record.data || {}).some((value) =>
        String(value).toLocaleLowerCase().includes(normalized),
      );
    const status = filter === 'all' || record.data?.status === filter;
    return matches && status;
  });
  const statuses = [...new Set(all.map((record) => record.data?.status).filter(Boolean))];
  if (kind === 'Project' || kind === 'Area') {
    return (
      <DirectoryList
        key={kind}
        kind={kind}
        items={filtered}
        statuses={statuses}
        filter={filter}
        setFilter={setFilter}
        onOpen={onOpen}
        onAdd={onAdd}
        partial={partial?.[kind]}
      />
    );
  }
  return (
    <section className="data-view">
      <div className="view-toolbar">
        <div>
          <h2 className="list-summary">
            {title ? title + ' · ' : ''}
            {filtered.length}
            {partial?.[kind] ? '+' : ''} records
          </h2>
        </div>
        <div className="toolbar-actions">
          {statuses.length > 0 && (
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {statusText(status)}
                </option>
              ))}
            </select>
          )}
          {onAdd && (
            <button className="add" onClick={() => onAdd(kind)}>
              <Icon name="plus" /> New{' '}
              {kindLabels[kind]?.replace(/s$/, '').toLowerCase() || 'record'}
            </button>
          )}
        </div>
      </div>
      {partial?.[kind] && <p className="warning">Only the first 250 records are loaded.</p>}
      {filtered.length ? (
        <div className="records-table">
          <div className="table-head">
            <span>Record</span>
            <span>Status</span>
            <span>Details</span>
            <span />
          </div>
          {filtered.map((record) => (
            <div className="record-row" key={record.id}>
              <button className="record-title" onClick={() => onOpen(kind, record)}>
                <b>{record.title}</b>
                {record.data?.parent_id && <small>Subtask</small>}
              </button>
              <span className={'pill status-pill status-' + statusClass(record.data?.status)}>
                {statusText(record.data?.status || 'active')}
              </span>
              <span className="record-detail">{summary(record, kind)}</span>
              {kind === 'Task' && !isTaskDone(record) && (
                <>
                  <button
                    className="mini-check"
                    aria-label={`Complete ${record.title}`}
                    onClick={() => onComplete(record)}
                  >
                    ✓
                  </button>
                  <button
                    className="subtask-add"
                    aria-label={`Add subtask to ${record.title}`}
                    onClick={() => onAdd(kind, { data: { parent_id: record.id } })}
                  >
                    +
                  </button>
                </>
              )}
              {kind !== 'Task' && (
                <button
                  className="row-arrow"
                  aria-label={`Open ${record.title}`}
                  onClick={() => onOpen(kind, record)}
                >
                  ↗
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title={
            partial?.[kind]
              ? 'No matching loaded records'
              : query
                ? 'No matches'
                : 'Nothing here yet'
          }
          detail={
            query
              ? 'Try a different search.'
              : onAdd
                ? 'Create a record to start building this space.'
                : 'Records created by integrations will appear here.'
          }
          onAdd={onAdd ? () => onAdd(kind) : undefined}
        />
      )}
    </section>
  );
}
