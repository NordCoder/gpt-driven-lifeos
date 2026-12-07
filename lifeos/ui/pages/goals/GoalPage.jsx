import React from 'react';
import { GoalProgress } from '../../entities/goal/GoalProgress.jsx';
import { SpaceHeader } from '../../shared/ui/SpaceHeader.jsx';
import { SpaceLinks } from '../../features/workspace-navigation/SpaceLinks.jsx';

export function GoalPage({ goal, records, partial, catalog, onOpen, onEdit, onAdd }) {
  if (!goal) return <p>Goal unavailable</p>;
  const projects = (records.Project || []).filter(
    (project) => !project.archived_at && project.data?.goal_id === goal.id,
  );
  const area = (catalog?.records?.Area || []).find((record) => record.id === goal.area_id);
  return (
    <section className="goal-page">
      {area && (
        <div className="space-breadcrumbs">
          <button type="button" onClick={() => onOpen('Area', area)}>
            {area.title}
          </button>
        </div>
      )}
      <SpaceHeader kind="Goal" record={goal} onEdit={onEdit}>
        <div className="goal-page-progress">
          <GoalProgress goal={goal} />
          <span>{goal.data?.status || 'active'}</span>
          {goal.data?.target_date && (
            <time dateTime={goal.data.target_date}>Target: {goal.data.target_date}</time>
          )}
        </div>
      </SpaceHeader>
      {partial?.Project && <p className="warning">Only the first 250 projects are shown.</p>}
      <SpaceLinks
        title="Projects"
        records={projects}
        onOpen={onOpen}
        onAdd={() => onAdd('Project', { area_id: goal.area_id, data: { goal_id: goal.id } })}
      />
    </section>
  );
}
