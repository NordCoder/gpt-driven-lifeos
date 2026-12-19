import React, { useState } from 'react';
import { ChevronRight, Plus, Target } from 'lucide-react';
import { GoalProgress } from '../../entities/goal/GoalProgress.jsx';
import { SpaceLinks } from '../../features/workspace-navigation/SpaceLinks.jsx';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';

function AreaGoal({ goal, projects, area, onOpen, onAdd }) {
  const [expanded, setExpanded] = useState(true);
  const projectsId = 'goal-projects-' + goal.id;
  const { status, target_date: target } = goal.data ?? {};
  const showStatus = status && status !== 'active';
  return (
    <div className="area-goal">
      <div className="area-goal-heading">
        <button type="button" className="area-goal-summary" onClick={() => onOpen('Goal', goal)}>
          <Target size={19} aria-hidden="true" />
          <span className="area-goal-title">
            <span className="sr-only">Open goal </span>
            {goal.title}
            {(showStatus || target) && (
              <span className="area-goal-meta">
                {showStatus && <span>{status}</span>}
                {target && <time dateTime={target}>{shortDateLabel(target)}</time>}
              </span>
            )}
          </span>
        </button>
        <GoalProgress goal={goal} hideWhenUnset />
        {projects.length > 0 && (
          <button
            className="browse-group-add area-goal-toggle"
            type="button"
            aria-label={'Projects for ' + goal.title}
            aria-expanded={expanded}
            aria-controls={projectsId}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronRight className="area-goal-chevron" size={17} aria-hidden="true" />
          </button>
        )}
      </div>
      {projects.length > 0 && (
        <AnimatedDisclosure open={expanded} id={projectsId}>
          <div className="area-goal-body">
            <SpaceLinks
              title="Projects"
              records={projects}
              onOpen={onOpen}
              onAdd={() => onAdd('Project', { area_id: area.id, data: { goal_id: goal.id } })}
            />
          </div>
        </AnimatedDisclosure>
      )}
    </div>
  );
}

export function AreaGoals({ area, space, onOpen, onAdd }) {
  if (!space.goals.length) return null;
  return (
    <section className="area-goals">
      <div className="space-links-heading">
        <h3>Goals</h3>
        <button
          className="browse-group-add"
          type="button"
          aria-label="Add goal"
          title="Add goal"
          onClick={() => onAdd('Goal', { area_id: area.id })}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
      {space.goals.map(({ goal, projects }) => (
        <AreaGoal key={goal.id} {...{ goal, projects, area, onOpen, onAdd }} />
      ))}
    </section>
  );
}
