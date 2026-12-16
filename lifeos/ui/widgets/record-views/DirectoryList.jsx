import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { statusText, summary } from '../../entities/record/presentation.mjs';
import { ProjectTree } from '../../features/workspace-navigation/ProjectTree.jsx';
import {
  availableProject,
  projectTree,
} from '../../features/workspace-navigation/project-tree.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';

const icons = {
  WorkspacePage: 'pages',
  Area: 'areas',
  Project: 'projects',
  Goal: 'goals',
  Collection: 'collections',
  JournalEntry: 'journal',
  Review: 'journal',
  Decision: 'goals',
  DailyPlan: 'calendar',
  WeeklyPlan: 'calendar',
  Routine: 'today',
  Metric: 'pages',
  Expense: 'finance',
  Income: 'finance',
  AutomationRun: 'automations',
  Event: 'calendar',
};

function directoryDetail(record, type) {
  const data = record.data || {};
  switch (type) {
    case 'WorkspacePage': {
      const blocks = data.layout?.length || 0;
      return `${blocks} ${blocks === 1 ? 'block' : 'blocks'}${data.show_on_home ? ' · Overview' : ''}`;
    }
    case 'Area':
      return '';
    case 'Project':
      return data.progress != null || data.target_date ? summary(record, type) : '';
    case 'Goal':
      return data.target_date || data.description;
    case 'Collection':
      return (data.fields?.length || 0) + ' fields';
    case 'Metric':
      return [data.value, data.unit, data.date].filter((value) => value != null).join(' ');
    case 'Routine':
      return data.habit?.cue || data.next_date || data.cadence;
    case 'JournalEntry':
      return data.date;
    default:
      return summary(record, type);
  }
}

export function DirectoryList({
  kind,
  items,
  title,
  children,
  statuses = [],
  filter,
  setFilter,
  onOpen,
  onAdd,
  partial,
  emptyMessage,
}) {
  const [disclosures, setDisclosures] = useState({});
  const projects = kind === 'Project';
  const plural = kindLabels[kind] || 'Records';
  const label = plural.replace(/s$/, '').toLowerCase();
  const count = String(items.length) + (partial ? '+' : '');
  const indexed = kind === 'Area' || kind === 'Collection';
  const byId = new Map(items.map((item) => [item.id, item]));
  // Navigation hides closed projects. The directory must keep them accessible.
  const nodes = projects
    ? [...projectTree(items), ...items.filter((item) => !availableProject(item))]
    : [];
  const expanded = projects
    ? Object.fromEntries(items.map(({ id }) => [id, disclosures[id] ?? true]))
    : {};
  const entry = ({ id }) => {
    const record = byId.get(id);
    const type = kind || record.kind;
    const status = record.data?.status;
    const fallback = icons[type] || 'integrations';
    const info = directoryDetail(record, type);
    const details = [
      !kind && kindLabels[type],
      status && status !== 'active' && statusText(status),
      info && info !== 'No details' && info !== 'No text' && info !== status && info,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <button
        key={id}
        type="button"
        className="browse-row"
        aria-label={record.title}
        onClick={() => onOpen(type, record)}
      >
        <span className="browse-icon">
          <RecordAppearance record={record} fallback={fallback} />
        </span>
        <span className="browse-row-label">{record.title}</span>
        {details && <small>{details}</small>}
      </button>
    );
  };
  return (
    <section
      className={
        'data-view browse-list directory-list' + (kind === 'Collection' ? ' collection-view' : '')
      }
      aria-label={title || plural}
    >
      <header className="browse-group-heading">
        <h3>
          {title || !plural.endsWith('s')
            ? (title || plural) + ' · ' + count
            : count + ' ' + (count === '1' ? label : plural.toLowerCase())}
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
        {children}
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
      <div className={'browse-card' + (indexed ? ' collection-grid' : '')}>
        {!items.length ? (
          <p className="browse-empty">
            {partial ? 'No matching loaded records' : emptyMessage || 'No matching records'}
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
