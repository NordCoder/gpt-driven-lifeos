import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { statusText, summary } from '../../entities/record/presentation.mjs';
import { ProjectTree } from '../../features/workspace-navigation/ProjectTree.jsx';
import {
  availableProject,
  projectTree,
} from '../../features/workspace-navigation/project-tree.mjs';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';

export function DirectoryList({
  kind,
  items,
  statuses,
  filter,
  setFilter,
  onOpen,
  onAdd,
  partial,
}) {
  const [disclosures, setDisclosures] = useState({});
  const projects = kind === 'Project';
  const label = kind.toLowerCase();
  const byId = new Map(items.map((item) => [item.id, item]));
  // Navigation hides closed projects. The directory must keep them accessible.
  const nodes = projects
    ? [...projectTree(items), ...items.filter((item) => !availableProject(item))]
    : [];
  const expanded = Object.fromEntries(items.map(({ id }) => [id, disclosures[id] ?? true]));
  const entry = ({ id }) => {
    const record = byId.get(id);
    const { status, progress, target_date } = record.data || {};
    const details = [
      status && status !== 'active' && statusText(status),
      projects && (progress != null || target_date) && summary(record, kind),
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <button
        key={id}
        type="button"
        className="browse-row"
        aria-label={record.title}
        onClick={() => onOpen(kind, record)}
      >
        <span className="browse-icon">
          <RecordAppearance record={record} fallback={label + 's'} />
        </span>
        <span className="browse-row-label">{record.title}</span>
        {details && <small>{details}</small>}
      </button>
    );
  };
  return (
    <section className="data-view browse-list directory-list" aria-label={kind + 's'}>
      <header className="browse-group-heading">
        <h3>
          {items.length}
          {partial ? '+' : ''} {label}
          {items.length !== 1 || partial ? 's' : ''}
        </h3>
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
          <button
            type="button"
            className="browse-group-add"
            aria-label={'New ' + label}
            onClick={() => onAdd(kind)}
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        )}
      </header>
      {partial && <p className="warning">Only the first 250 records are loaded.</p>}
      <div className={'browse-card' + (projects ? '' : ' collection-grid')}>
        {!items.length ? (
          <p className="browse-empty">
            {partial ? 'No matching loaded records' : 'No ' + label + 's found'}
          </p>
        ) : projects ? (
          <ProjectTree
            nodes={nodes}
            expanded={expanded}
            onToggle={(id, open) => setDisclosures((prev) => ({ ...prev, [id]: open }))}
            entry={entry}
            prefix="directory"
          />
        ) : (
          items.map(entry)
        )}
      </div>
    </section>
  );
}
