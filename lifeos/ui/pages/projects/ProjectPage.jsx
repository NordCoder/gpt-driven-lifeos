import React from 'react';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function ProjectPage({
  project,
  records,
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
  const openTasks = tasks.filter((task) => !['done', 'cancelled'].includes(task.data?.status));
  const done = tasks.length - openTasks.length;
  const progress =
    project?.data?.progress ?? (tasks.length ? Math.round((done / tasks.length) * 100) : 0);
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
