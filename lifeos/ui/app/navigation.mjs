export const primaryNavigation = [
  ['home', 'Overview', 'home'],
  ['today', 'Today', 'today'],
  ['tasks', 'Tasks', 'tasks'],
  ['calendar', 'Calendar', 'calendar'],
  ['week', 'Week', 'week'],
  ['inbox', 'Inbox', 'inbox'],
  ['areas', 'Areas', 'areas'],
  ['projects', 'Projects', 'projects'],
  ['journal', 'Journal', 'journal'],
];

export const secondaryNavigation = [
  ['completed', 'Completed', 'completed'],
  ['activity', 'Activity', 'activity'],
  ['collections', 'Collections', 'collections'],
  ['integrations', 'Integrations', 'integrations'],
  ['automations', 'Automations', 'automations'],
];

const mobileRoutes = new Set(['home', 'today', 'tasks', 'areas']);
export const mobileNavigation = primaryNavigation.filter(([id]) => mobileRoutes.has(id));

const routeTitles = new Map(
  [...primaryNavigation, ...secondaryNavigation].map(([id, title]) => [id, title]),
);
routeTitles.set('finance', 'Finance');

const detailTitles = {
  area: 'Area',
  subject: 'Subject',
  collection: 'Collection',
  project: 'Project',
};

export function normalizeRoute(hash = '') {
  const route = String(hash).replace(/^#/, '');
  if (routeTitles.has(route)) return route;
  if (/^(collection|area|subject|project):los_[a-f0-9]{32}$/.test(route)) return route;
  return 'home';
}

export function getRouteTitle(route) {
  return routeTitles.get(route) ?? detailTitles[route.split(':')[0]] ?? 'Workspace';
}
