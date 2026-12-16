import { listRoute, taskLists, listForRoute } from '../../domain/task-lists.mjs';
import { parseNotesRoute, parseDocumentRoute } from '../features/notes/notes-routes.mjs';

export const primaryNavigation = [
  ['search', 'Search', 'search'],
  ['inbox', 'Inbox', 'inbox'],
  ['today', 'Today', 'today'],
  ['week', 'Week', 'week'],
  ['calendar', 'Calendar', 'calendar'],
  ['tasks', 'Filters & Labels', 'tags'],
  ['home', 'Overview', 'home'],
  ['finance', 'Finance', 'finance'],
  ['habits', 'Habits', 'habits'],
  ['areas', 'Areas', 'areas'],
  ['goals', 'Goals', 'goals'],
  ['projects', 'Projects', 'projects'],
  ['pages', 'Pages', 'pages'],
  ...taskLists.map((list) => [listRoute(list), list.title, list.key]),
  ['journal', 'Notes', 'journal'],
];

// Legacy index routes remain valid, but workspace structure is browsed in the rail.
export const quickNavigation = primaryNavigation.filter(([route]) =>
  ['search', 'inbox', 'today', 'week', 'calendar', 'tasks', 'home', 'finance', 'habits'].includes(
    route,
  ),
);
export const workspaceNavigation = primaryNavigation.filter(
  ([route]) => ['pages', 'journal'].includes(route) || listForRoute(route),
);

export const secondaryNavigation = [
  ['completed', 'Completed', 'completed'],
  ['archive', 'Archive', 'archive'],
  ['activity', 'Activity', 'activity'],
  ['collections', 'Collections', 'collections'],
];

// Preserve bookmarks and previously saved records outside the active navigation.
const legacyNavigation = [
  ['routines', 'Routines', 'today'],
  ['metrics', 'Metrics', 'pages'],
  ['daily-plans', 'Daily plans', 'calendar'],
  ['weekly-plans', 'Weekly plans', 'week'],
  ['reviews', 'Reviews', 'journal'],
  ['decisions', 'Decisions', 'goals'],
  ['integrations', 'Integrations', 'integrations'],
  ['automations', 'Automations', 'automations'],
];

export const mobileNavigation = [
  ...['inbox', 'week', 'today'].map((route) => primaryNavigation.find(([id]) => id === route)),
  ['favorites', 'Favorites', 'favorites'],
  ['browse', 'Browse', 'browse'],
];

const routeTitles = new Map(
  [...primaryNavigation, ...secondaryNavigation, ...legacyNavigation].map(([id, title]) => [
    id,
    title,
  ]),
);
routeTitles.set('browse', 'Browse');
routeTitles.set('favorites', 'Favorites');

const detailTitles = {
  area: 'Area',
  subject: 'Subject',
  collection: 'Collection',
  project: 'Project',
  goal: 'Goal',
  page: 'Page',
};

export function normalizeRoute(hash = '') {
  const route = String(hash).replace(/^#/, '');
  const list = taskLists.find((item) => item.key === route);
  if (list) return listRoute(list);
  if (routeTitles.has(route) || parseNotesRoute(route) || parseDocumentRoute(route)) return route;
  if (/^(collection|area|subject|project|goal|page):los_[a-f0-9]{32}$/.test(route)) return route;
  return 'home';
}

export function getRouteTitle(route) {
  return (
    routeTitles.get(route) ??
    (parseDocumentRoute(route) ? 'Document' : null) ??
    (parseNotesRoute(route) ? 'Notes' : detailTitles[route.split(':')[0]]) ??
    'Workspace'
  );
}

const filterableViews = new Set([
  'today',
  'week',
  'routines',
  'metrics',
  'daily-plans',
  'weekly-plans',
  'reviews',
  'decisions',
  'calendar',
  'tasks',
  'inbox',
  'archive',
  'projects',
  'journal',
  'finance',
  'integrations',
  'automations',
]);

/** The search dialog offers a local filter only where the route consumes it. */
export function viewSupportsFilter(route) {
  return (
    Boolean(parseNotesRoute(route)) ||
    Boolean(listForRoute(route)) ||
    filterableViews.has(route) ||
    /^(project|subject|collection):/.test(route)
  );
}
