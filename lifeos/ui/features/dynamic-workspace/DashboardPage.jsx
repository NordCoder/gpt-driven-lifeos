import React from 'react';
import { aggregate, groupRows } from '../../config.mjs';
import { GoalProgress } from '../../entities/goal/GoalProgress.jsx';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import {
  aggregateLabel,
  blockRows,
  columnValue,
  defaultColumns,
  formattedValue,
} from './block-model.mjs';
import { DashboardCalendar } from './DashboardCalendar.jsx';
import { DashboardChart } from './DashboardChart.jsx';

function Value({ row, column, block }) {
  const value = columnValue(row, column, block);
  const label = formattedValue(value, column, row);
  if (column.format === 'progress' && Number.isFinite(value))
    return (
      <span className="dashboard-progress">
        <progress
          value={Math.max(0, Math.min(100, value))}
          max="100"
          aria-label={column.label || column.field}
        />
        {label}
      </span>
    );
  return <span className={column.format === 'badge' ? 'dashboard-badge' : undefined}>{label}</span>;
}

function RecordLink({ row, onOpen }) {
  return (
    <button className="dashboard-record-link" onClick={() => onOpen(row.kind, row)}>
      {row.title}
    </button>
  );
}

function DashboardTable({ block, rows, onOpen }) {
  const columns = block.columns?.length ? block.columns : defaultColumns;
  return (
    <div className="dashboard-table-scroll">
      <table className="dashboard-table">
        <colgroup>
          {columns.map((column) => (
            <col key={column.field} width={column.width} />
          ))}
          <col />
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.field} scope="col">
                {column.label || column.field}
              </th>
            ))}
            <th scope="col">Open</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => (
                <td key={column.field}>
                  <Value row={row} column={column} block={block} />
                </td>
              ))}
              <td>
                <button
                  className="ghost-button"
                  aria-label={'Open ' + row.title}
                  onClick={() => onOpen(row.kind, row)}
                >
                  ↗
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockContent({ block, rows, onOpen, onComplete, partial }) {
  switch (block.type) {
    case 'text':
      return <div className="dashboard-text">{block.text}</div>;
    case 'cards':
      return (
        <div className="dashboard-metric">
          <strong>{aggregateLabel(aggregate(rows, block), block)}</strong>
          <small>
            {rows.length} {partial ? 'loaded records (incomplete)' : 'records'} ·{' '}
            {block.aggregation || 'count'}
          </small>
        </div>
      );
    case 'chart':
      return <DashboardChart block={block} rows={rows} />;
    case 'calendar':
      return <DashboardCalendar block={block} rows={rows} onOpen={onOpen} />;
    case 'table':
      return rows.length ? (
        <DashboardTable block={block} rows={rows} onOpen={onOpen} />
      ) : (
        <p className="planning-empty">
          {partial ? 'No matching loaded records.' : 'No matching records.'}
        </p>
      );
    case 'board':
      return rows.length ? (
        <div className="dashboard-board">
          {groupRows(rows, block).map(([label, members]) => (
            <section key={label} className="dashboard-lane">
              <h4>
                {label} <small>{members.length}</small>
              </h4>
              {members.map((row) => (
                <RecordLink key={row.id} row={row} onOpen={onOpen} />
              ))}
            </section>
          ))}
        </div>
      ) : (
        <p className="planning-empty">
          {partial ? 'No matching loaded records.' : 'No matching records.'}
        </p>
      );
    case 'list':
      return rows.length ? (
        rows.map((row) =>
          row.kind === 'Task' ? (
            <TaskRow key={row.id} record={row} onOpen={onOpen} onComplete={onComplete} />
          ) : row.kind === 'Goal' ? (
            <div className="dashboard-goal-row" key={row.id}>
              <RecordLink row={row} onOpen={onOpen} />
              <GoalProgress goal={row} />
            </div>
          ) : (
            <RecordLink key={row.id} row={row} onOpen={onOpen} />
          ),
        )
      ) : (
        <p className="planning-empty">
          {partial ? 'No matching loaded records.' : 'No matching records.'}
        </p>
      );
    default:
      return <p className="warning">Unsupported block type.</p>;
  }
}

const creatableKinds = new Set([
  'Task',
  'Event',
  'JournalEntry',
  'Expense',
  'Income',
  'Metric',
  'CollectionRecord',
  'Goal',
  'Project',
  'Routine',
  'Review',
  'Decision',
]);

export function DashboardPage({
  dashboard,
  onOpen,
  onComplete,
  onEdit,
  onAdd,
  embedded = false,
  preview = false,
}) {
  const { page, blocks } = dashboard;
  const now = new Date();
  return (
    <section className="dashboard-page">
      {!preview && (
        <SpaceHeader kind="Page" record={page} onEdit={onEdit}>
          {embedded && <h3>{page.title}</h3>}
        </SpaceHeader>
      )}
      {!blocks.length && (
        <p className="planning-empty">This page is empty. Edit it to add blocks.</p>
      )}
      <div className="dashboard-grid">
        {blocks.map(({ block, result }) => (
          <section key={block.key} className={'dashboard-block span-' + (block.span || 2)}>
            <div className="dashboard-block-heading">
              <h3>{block.title}</h3>
              {!preview &&
                block.source &&
                creatableKinds.has(block.source.kind) &&
                (block.source.kind !== 'Goal' || block.source.area_id) &&
                !block.source.plan_scope &&
                !block.source.query &&
                (block.source.kind !== 'CollectionRecord' || block.source.collection_id) &&
                !result.error && (
                  <button
                    className="ghost-button"
                    aria-label={'Add record to ' + block.title}
                    onClick={() => {
                      const { kind, area_id, project_id, collection_id } = block.source;
                      onAdd(kind, { area_id, project_id, collection_id, preserveScope: embedded });
                    }}
                  >
                    + Add
                  </button>
                )}
            </div>
            {result.error ? (
              <p role="alert" className="warning">
                Source unavailable: {result.error}
              </p>
            ) : (
              <>
                {result.partial && (
                  <p className="warning">
                    Partial data: first 250 records. Totals and filters may be incomplete.
                  </p>
                )}
                {result.noPlan && <p className="planning-caption">No plan for this period.</p>}
                <BlockContent
                  block={block}
                  rows={blockRows(block, result.items, now)}
                  partial={result.partial}
                  onOpen={onOpen}
                  onComplete={onComplete}
                />
              </>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}
