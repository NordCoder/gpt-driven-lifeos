export function goalProgress(goal) {
  const value = goal?.data?.progress;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100) {
    return value;
  }
  return goal?.data?.status === 'completed' ? 100 : null;
}

export function organizeArea(areaId, records = {}) {
  const order = (rows) => [...rows].sort((a, b) => a.title.localeCompare(b.title));
  const goals = order(
    (records.Goal || []).filter((row) => row.area_id === areaId && !row.archived_at),
  );
  const goalIds = new Set(goals.map((goal) => goal.id));
  const projects = order(
    (records.Project || []).filter(
      (row) =>
        !row.archived_at &&
        (row.area_id === areaId || (!row.area_id && goalIds.has(row.data?.goal_id))),
    ),
  );
  return {
    goals: goals.map((goal) => ({
      goal,
      projects: projects.filter((project) => project.data?.goal_id === goal.id),
    })),
    independentProjects: projects.filter((project) => !goalIds.has(project.data?.goal_id)),
  };
}
