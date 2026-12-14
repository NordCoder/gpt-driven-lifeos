import { taskLists } from '../../../domain/task-lists.mjs';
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
  const areas = sort(
    Area.filter((item) => active(item) && !taskLists.some((list) => list.id === item.id)),
  );
  const goals = sort(Goal.filter(active));
  const projects = sort(Project.filter(active));
  const roots = projectTree(projects);
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const areaFor = (project) => project.area_id || goalById.get(project.data?.goal_id)?.area_id;
  const groups = new Map(areas.map((area) => [area.id, { ...area, goals: [], projects: [] }]));
  const standaloneGoals = [];
  const standaloneProjects = [];
  for (const goal of goals) (groups.get(goal.area_id)?.goals ?? standaloneGoals).push(goal);
  for (const project of roots)
    (groups.get(areaFor(project))?.projects ?? standaloneProjects).push(project);
  const pages = sort(WorkspacePage.filter(active));
  const favorites = sort(
    [...areas, ...goals, ...projects, ...pages].filter((record) => record.data?.favorite),
  );
  return {
    areas: [...groups.values()],
    standaloneGoals,
    standaloneProjects,
    favorites,
    pages,
  };
}

export const recordRoute = (record) =>
  (record.kind === 'WorkspacePage' ? 'page' : record.kind.toLowerCase()) + ':' + record.id;
export const recordIcon = (record) =>
  record.kind === 'WorkspacePage' ? 'pages' : record.kind.toLowerCase() + 's';
