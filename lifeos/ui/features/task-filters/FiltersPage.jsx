import React, { useState } from 'react';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { taskLabels } from '../../entities/task/presentation.mjs';
import { todayKey } from '../../shared/lib/dates.mjs';
import { filterTasks, openTask } from './filter-model.mjs';

export function FiltersPage({ records, catalog, partial, onAdd, ...props }) {
  const [mode, setMode] = useState('all');
  const [label, setLabel] = useState('');
  const [project, setProject] = useState('');
  const tasks = records.Task || [];
  const labels = [
    ...new Set(tasks.filter(openTask).flatMap((task) => taskLabels(task.data?.labels))),
  ].sort();
  const projects = catalog?.records.Project || [];
  const filtered = filterTasks(tasks, { mode, label, project, today: todayKey() });
  return (
    <section className="filters-page">
      <div className="workspace-filters">
        <label>
          Filter
          <select
            aria-label="Filter"
            value={mode}
            onChange={(event) => setMode(event.target.value)}
          >
            <option value="all">All tasks</option>
            <option value="overdue">Overdue deadlines</option>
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
            onChange={(event) => setLabel(event.target.value)}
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
            onChange={(event) => setProject(event.target.value)}
          >
            <option value="">All projects</option>
            <option value="inbox">Inbox</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {partial?.Task && <p className="warning">Only the first 250 tasks are shown.</p>}
      <TaskListView {...props} records={{ Task: filtered }} onAdd={onAdd} />
    </section>
  );
}
