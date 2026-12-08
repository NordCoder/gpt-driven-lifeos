import React from 'react';
import { projectMetrics } from './project-metrics.mjs';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function ProjectPage({
  project,
  records,
  partial,
  onEdit,
  onOpen,
  onAdd,
  onComplete,
  query,
}) {
  const tasks = records.Task || [];
  const { open, done, cancelled, progress, manual } = projectMetrics(
    tasks,
    project?.data?.progress,
    partial?.Task,
  );
  return (
    <section className="project-view">
      <div className="project-template">
        <SpaceHeader kind="Project" record={project} onEdit={onEdit} />
      </div>
      <div className="project-metrics">
        <div>
          <span className="project-metric-label">Progress</span>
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
          <span className="project-metric-label">Open tasks</span>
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
          <span className="project-metric-label">Target</span>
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
        onAdd={(kind, defaults = {}) =>
          onAdd(kind, defaults.preserveScope ? defaults : { project_id: project.id, ...defaults })
        }
        onComplete={onComplete}
        query={query}
      />
    </section>
  );
}
