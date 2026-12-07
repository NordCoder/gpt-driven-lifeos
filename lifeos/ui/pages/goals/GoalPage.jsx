import React from 'react';
import { SpaceLinks } from '../../features/workspace-navigation/SpaceLinks.jsx';

export function GoalPage({ goal, records, partial, onOpen, onEdit, onAdd }) {
  if (!goal) return <p>Goal unavailable</p>;
  const projects = (records.Project || []).filter((project) => project.data?.goal_id === goal.id);
  return (
    <section className="goal-page">
      <div className="view-toolbar">
        <div>
          <span className="kicker">GOAL</span>
          <h2>{goal.title}</h2>
          {goal.data?.description && <p className="view-description">{goal.data.description}</p>}
        </div>
        <button className="cancel" onClick={() => onEdit(goal)}>
          Edit goal
        </button>
      </div>
      {goal.data?.target_date && <p>Target: {goal.data.target_date}</p>}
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
