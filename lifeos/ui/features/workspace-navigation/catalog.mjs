const active = (record) =>
  !record.archived_at && !['completed', 'cancelled'].includes(record.data?.status);
const sort = (items) => [...items].sort((a, b) => a.title.localeCompare(b.title));

export function buildNavigationCatalog({ Area = [], Goal = [], Project = [] } = {}) {
  const areas = sort(Area.filter(active));
  const goals = sort(Goal.filter(active));
  const projects = sort(Project.filter(active));
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const areaFor = (project) => project.area_id || goalById.get(project.data?.goal_id)?.area_id;
  const areaIds = new Set(areas.map((area) => area.id));
  const favorites = sort(
    [...areas, ...goals, ...projects].filter((record) => record.data?.favorite),
  );
  return {
    areas: areas.map((area) => ({
      ...area,
      goals: goals.filter((goal) => goal.area_id === area.id),
      projects: projects.filter((project) => areaFor(project) === area.id),
    })),
    standaloneProjects: projects.filter((project) => !areaIds.has(areaFor(project))),
    favorites,
  };
}

export const recordRoute = (record) => record.kind.toLowerCase() + ':' + record.id;
