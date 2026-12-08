import React, { useContext, useState } from 'react';
import { FilterPreferences } from './useFilterPreferences.mjs';
import { SavedFilters } from './SavedFilters.jsx';
import { defaultFilter } from './saved-filters.mjs';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { taskLabels } from '../../entities/task/presentation.mjs';
import { todayKey } from '../../shared/lib/dates.mjs';
import { filterTasks, openTask } from './filter-model.mjs';

export function FiltersPage({ records, catalog, partial, onAdd, ...props }) {
  const [localSettings, setLocalSettings] = useState(defaultFilter);
  const preferences = useContext(FilterPreferences);
  const settings = preferences?.settings || localSettings;
  const setSettings = preferences?.onSettings || setLocalSettings;
  const update = (key, value) => setSettings({ ...settings, [key]: value });
  const { mode, label, project, status, priority } = settings;
  const tasks = records.Task || [];
  const labels = [
    ...new Set(tasks.filter(openTask).flatMap((task) => taskLabels(task.data?.labels))),
  ].sort();
  const projects = catalog?.records.Project || [];
  const statuses = [
    ...new Set(
      tasks.filter(openTask).map((task) => String(task.data?.status || 'todo').toLowerCase()),
    ),
  ].sort();
  const filtered = filterTasks(tasks, { ...settings, today: todayKey() });
  return (
    <section className="filters-page">
      <div className="workspace-filters">
        <label>
          Filter
          <select
            aria-label="Filter"
            value={mode}
            onChange={(event) => update('mode', event.target.value)}
          >
            <option value="all">All tasks</option>
            <option value="overdue">Overdue deadlines</option>
            <option value="today">Due or scheduled today</option>
            <option value="scheduled">Scheduled</option>
            <option value="undated">No date</option>
            <option value="waiting">Waiting</option>
            <option value="quick">Quick tasks (15 min)</option>
          </select>
        </label>
        <label>
          Label
          <select
            aria-label="Label"
            value={label}
            onChange={(event) => update('label', event.target.value)}
          >
            <option value="">All labels</option>
            {label && !labels.includes(label) && <option value={label}>{label}</option>}
            {labels.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Project
          <select
            aria-label="Project"
            value={project}
            onChange={(event) => update('project', event.target.value)}
          >
            <option value="">All projects</option>
            <option value="inbox">Inbox</option>
            {project && project !== 'inbox' && !projects.some((item) => item.id === project) && (
              <option value={project}>Unavailable project</option>
            )}
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            aria-label="Task status"
            value={status}
            onChange={(event) => update('status', event.target.value)}
          >
            <option value="">All statuses</option>
            {status && !statuses.includes(status) && <option value={status}>{status}</option>}
            {statuses.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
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
      </div>
      <SavedFilters />
      {partial?.Task && <p className="warning">Only the first 250 tasks are shown.</p>}
      <TaskListView
        {...props}
        hideStatusFilter
        disableOrder={mode !== 'all' || Boolean(label || project || status || priority)}
        records={{ Task: filtered }}
        onAdd={onAdd}
      />
    </section>
  );
}
