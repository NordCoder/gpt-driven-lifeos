import React, { useContext, useState } from 'react';
import { RotateCcw, CalendarDays, Tags, FolderKanban, CircleDot, Flag } from 'lucide-react';
import { SearchField } from '../../shared/ui/SearchField.jsx';
import { FilterPreferences } from './useFilterPreferences.mjs';
import { SavedFilters } from './SavedFilters.jsx';
import { defaultFilter, filterIsActive } from './saved-filters.mjs';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { taskLabels } from '../../entities/task/presentation.mjs';
import { todayKey } from '../../shared/lib/dates.mjs';
import { filterTasks, openTask } from './filter-model.mjs';
import { isTaskCancelled } from '../../entities/task/status.mjs';

export function FiltersPage({ records, catalog, partial, onAdd, ...props }) {
  const [localSettings, setLocalSettings] = useState(defaultFilter);
  const preferences = useContext(FilterPreferences);
  const settings = preferences?.settings || localSettings;
  const setSettings = preferences?.onSettings || setLocalSettings;
  const update = (key, value) => setSettings({ ...settings, [key]: value });
  const { mode, label, project, status, priority, query: textQuery = '' } = settings;
  const active = filterIsActive(settings) || Boolean(props.query);
  const tasks = records.Task || [];
  const labels = [
    ...new Set(
      tasks
        .filter(
          (task) =>
            openTask(task) ||
            (status === 'cancelled' && !task.archived_at && isTaskCancelled(task)),
        )
        .flatMap((task) => taskLabels(task.data?.labels)),
    ),
  ].sort();
  const projects = (catalog?.records.Project || []).filter((item) => !item.archived_at);
  const statuses = [
    ...new Set(
      tasks
        .filter((task) => openTask(task) || (!task.archived_at && isTaskCancelled(task)))
        .map((task) => String(task.data?.status || 'todo').toLowerCase()),
    ),
  ].sort();
  const filtered = filterTasks(tasks, { ...settings, today: todayKey() });
  const missingProject =
    project &&
    !['inbox', 'no-project'].includes(project) &&
    !projects.some((item) => item.id === project);
  const missingLabel = label && !labels.includes(label);
  return (
    <section className="filters-page">
      <SearchField
        aria-label="Filter task text"
        placeholder="Search tasks…"
        maxLength={300}
        value={textQuery}
        onChange={(value) => update('query', value)}
      />
      <div className="workspace-filters">
        <label>
          <CalendarDays size={16} aria-hidden="true" />
          <select
            aria-label="Filter"
            value={mode}
            onChange={(event) => update('mode', event.target.value)}
          >
            <option value="all">All tasks</option>
            <option value="overdue">Overdue deadlines</option>
            <option value="today">Due or scheduled today</option>
            <option value="scheduled">Scheduled</option>
            <option value="deadline">Has deadline</option>
            <option value="undated">No date</option>
            <option value="waiting">Waiting</option>
            <option value="quick">Quick tasks (15 min)</option>
          </select>
        </label>
        <label>
          <Tags size={16} aria-hidden="true" />
          <select
            aria-label="Label"
            value={label}
            onChange={(event) => update('label', event.target.value)}
          >
            <option value="">All labels</option>
            {missingLabel && <option value={label}>{label} (not in loaded tasks)</option>}
            {labels.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          <FolderKanban size={16} aria-hidden="true" />
          <select
            aria-label="Project"
            value={project}
            onChange={(event) => update('project', event.target.value)}
          >
            <option value="">All projects</option>
            <option value="inbox">Inbox</option>
            <option value="no-project">No project</option>
            {missingProject && <option value={project}>Unavailable project</option>}
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          <CircleDot size={16} aria-hidden="true" />
          <select
            aria-label="Task status"
            value={status}
            onChange={(event) => update('status', event.target.value)}
          >
            <option value="">All statuses</option>
            {status && !statuses.includes(status) && status !== 'cancelled' && (
              <option value={status}>{status}</option>
            )}
            {!statuses.includes('cancelled') && <option value="cancelled">cancelled</option>}
            {statuses.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          <Flag size={16} aria-hidden="true" />
          <select
            aria-label="Task priority"
            value={priority}
            onChange={(event) => update('priority', event.target.value)}
          >
            <option value="">All priorities</option>
            {['urgent', 'high', 'normal', 'low'].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <button
          className="ghost-button"
          aria-label="Clear saved-filter criteria"
          type="button"
          onClick={() => setSettings(defaultFilter)}
        >
          <RotateCcw size={15} aria-hidden="true" /> Reset
        </button>
      </div>
      {(missingLabel || missingProject) && (
        <p className="warning" role="status">
          A selected label or project is not in the loaded catalog. Its exact filter is retained.
        </p>
      )}
      <SavedFilters />
      {partial?.Task && (
        <p className="warning" role="status">
          Only the first 250 tasks are loaded. Results may be incomplete.
        </p>
      )}
      {active && (
        <p className="planning-caption">
          New tasks use normal creation defaults and may not match these filters. Clear the criteria
          and the header search to find them.
        </p>
      )}
      <TaskListView
        {...props}
        hideStatusFilter
        includeCancelled={status === 'cancelled'}
        disableOrder
        filteredView={active}
        sortMode={settings.sort}
        onSortChange={(value) => update('sort', value)}
        records={{ Task: filtered }}
        onAdd={onAdd}
      />
    </section>
  );
}
