import React from 'react';
import { DataView } from '../../widgets/record-views/DataView.jsx';
import { statusText, statusClass } from '../../entities/record/presentation.mjs';

export function ProjectPage({ project, records, onOpen, onAdd, onComplete, query }) {
  const tasks = records.Task || [];
  const openTasks = tasks.filter((task) => !['done', 'cancelled'].includes(task.data?.status));
  const done = tasks.length - openTasks.length;
  const progress =
    project?.data?.progress ?? (tasks.length ? Math.round((done / tasks.length) * 100) : 0);
  return (
    <section className="project-view">
      <div className="project-template">
        <div>
          <span className="kicker">PROJECT TEMPLATE</span>
          <h2>{project?.title || 'Project'}</h2>
          <p>
            {project?.data?.description ||
              'A focused container with its own status, timeline and task list.'}
          </p>
        </div>
        <span className={'pill status-pill status-' + statusClass(project?.data?.status)}>
          {statusText(project?.data?.status || 'active')}
        </span>
      </div>
      <div className="project-metrics">
        <div>
          <span className="kicker">PROGRESS</span>
          <b>{progress}%</b>
          <div className="progress-track">
            <i style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>
        </div>
        <div>
          <span className="kicker">OPEN TASKS</span>
          <b>{openTasks.length}</b>
          <small>{done} completed</small>
        </div>
        <div>
          <span className="kicker">TARGET</span>
          <b>{project?.data?.target_date || 'No date'}</b>
        </div>
      </div>
      <DataView
        kind="Task"
        records={{ Task: tasks }}
        onOpen={onOpen}
        onAdd={(kind, defaults = {}) => onAdd(kind, { ...defaults, project_id: project.id })}
        onComplete={onComplete}
        query={query}
      />
    </section>
  );
}
