import React from 'react';
import { projectMetrics } from './project-metrics.mjs';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function ProjectPage({
  project,
  records,
  partial,
  catalog,
  onEdit,
  onOpen,
  onAdd,
  onComplete,
  query,
}) {
  const area = (catalog?.records.Area || []).find((item) => item.id === project?.area_id);
  const goal = (catalog?.records.Goal || []).find((item) => item.id === project?.data?.goal_id);
  const tasks = records.Task || [];
  const { open, done, cancelled, progress, manual } = projectMetrics(
    tasks,
    project?.data?.progress,
    partial?.Task,
  );
  return (
    <section className="project-view">
      <div className="project-template">
        <div>
          <span className="kicker">PROJECT</span>
          <h2>{project?.title || 'Project'}</h2>
          {project?.data?.description && <p>{project.data.description}</p>}
        </div>
        <button className="cancel" onClick={() => onEdit(project)}>
          Edit project
        </button>
      </div>
      {(area || goal) && (
        <div className="space-breadcrumbs">
          {area && <button onClick={() => onOpen('Area', area)}>{area.title}</button>}
          {goal && <button onClick={() => onOpen('Goal', goal)}>{goal.title}</button>}
        </div>
      )}
      <div className="project-metrics">
        <div>
          <span className="kicker">PROGRESS</span>
          <b>{progress == null ? '—' : progress + '%'}</b>
          {progress != null && (
            <progress
              className="project-progress"
              value={progress}
              max={100}
              aria-label="Project progress"
            />
          )}
          <small>
            {manual
              ? 'Manual estimate'
              : progress == null
                ? 'Incomplete task data'
                : 'Completed / active tasks'}
          </small>
        </div>
        <div>
          <span className="kicker">OPEN TASKS</span>
          <b>
            {open}
            {partial?.Task ? '+' : ''}
          </b>
          <small>
            {done}
            {partial?.Task ? '+' : ''} completed{cancelled ? ' · ' + cancelled + ' cancelled' : ''}
          </small>
        </div>
        <div>
          <span className="kicker">TARGET</span>
          <b className="project-target">
            {project?.data?.target_date
              ? shortDateLabel(project.data.target_date) +
                ' ' +
                project.data.target_date.slice(0, 4)
              : 'No date'}
          </b>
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
