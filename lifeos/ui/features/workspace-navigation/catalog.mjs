import { projectTree } from './project-tree.mjs';

const active = (record) =>
  !record.archived_at && !['completed', 'cancelled'].includes(record.data?.status);
const sort = (items) => [...items].sort((a, b) => a.title.localeCompare(b.title));

export function buildNavigationCatalog({
  Area = [],
  Goal = [],
  Project = [],
  WorkspacePage = [],
} = {}) {
  const areas = sort(Area.filter(active));
  const goals = sort(Goal.filter(active));
  const projects = sort(Project.filter(active));
  const roots = projectTree(projects);
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const areaFor = (project) => project.area_id || goalById.get(project.data?.goal_id)?.area_id;
  const areaIds = new Set(areas.map((area) => area.id));
  const pages = sort(WorkspacePage.filter(active));
  const favorites = sort(
    [...areas, ...goals, ...projects, ...pages].filter((record) => record.data?.favorite),
  );
  return {
    areas: areas.map((area) => ({
      ...area,
      goals: goals.filter((goal) => goal.area_id === area.id),
      projects: roots.filter((project) => areaFor(project) === area.id),
    })),
    standaloneGoals: goals.filter((goal) => !areaIds.has(goal.area_id)),
    standaloneProjects: roots.filter((project) => !areaIds.has(areaFor(project))),
    favorites,
    pages,
  };
}

export const recordRoute = (record) =>
  (record.kind === 'WorkspacePage' ? 'page' : record.kind.toLowerCase()) + ':' + record.id;
export const recordIcon = (record) =>
  record.kind === 'WorkspacePage' ? 'pages' : record.kind.toLowerCase() + 's';
