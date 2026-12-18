import React from 'react';
import { ChevronRight, Plus, Target } from 'lucide-react';
import { GoalProgress } from '../../entities/goal/GoalProgress.jsx';
import { SpaceLinks } from '../../features/workspace-navigation/SpaceLinks.jsx';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';

export function AreaGoals({ area, space, onOpen, onAdd }) {
  if (!space.goals.length) return null;
  return (
    <section className="area-goals">
      <div className="space-links-heading">
        <h3>Goals</h3>
        <button
          className="ghost-button"
          type="button"
          onClick={() => onAdd('Goal', { area_id: area.id })}
        >
          <Plus size={16} aria-hidden="true" /> Add goal
        </button>
      </div>
      {space.goals.map(({ goal, projects }) => (
        <details className="area-goal" key={goal.id} open>
          <summary className="area-goal-summary">
            <ChevronRight className="area-goal-chevron" size={16} aria-hidden="true" />
            <Target size={17} aria-hidden="true" />
            <span className="area-goal-title">{goal.title}</span>
            <GoalProgress goal={goal} />
          </summary>
          <div className="area-goal-body">
            <div className="area-goal-meta">
              <button className="ghost-button" type="button" onClick={() => onOpen('Goal', goal)}>
                Open goal <ChevronRight size={14} aria-hidden="true" />
              </button>
              <span>{goal.data?.status || 'active'}</span>
              {goal.data?.target_date && (
                <time dateTime={goal.data.target_date}>
                  {shortDateLabel(goal.data.target_date)}
                </time>
              )}
            </div>
            {projects.length > 0 && (
              <SpaceLinks
                title="Projects"
                records={projects}
                onOpen={onOpen}
                onAdd={() => onAdd('Project', { area_id: area.id, data: { goal_id: goal.id } })}
              />
            )}
          </div>
        </details>
      ))}
    </section>
  );
}
