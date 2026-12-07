import React from 'react';
import { goalProgress } from './progress.mjs';

export function GoalProgress({ goal }) {
  const progress = goalProgress(goal);
  return (
    <span className="goal-progress">
      {progress == null ? (
        <span className="goal-progress-unset">Progress not set</span>
      ) : (
        <>
          <progress value={progress} max={100} aria-label={goal.title + ' progress'} />
          <span>
            {new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(progress)}%
          </span>
        </>
      )}
    </span>
  );
}
