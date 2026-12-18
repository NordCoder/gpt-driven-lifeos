import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getRouteTitle, normalizeRoute, primaryNavigation, secondaryNavigation, quickNavigation, workspaceNavigation, viewSupportsFilter } from './ui/app/navigation.mjs';

test('navigation accepts all supported routes and record details', () => {
  for (const [id, title] of [...primaryNavigation, ...secondaryNavigation]) {
    assert.equal(normalizeRoute('#' + id), id);
    assert.equal(getRouteTitle(id), title);
  }
  assert.equal(normalizeRoute('#finance'), 'finance');
  for (const kind of ['area', 'project', 'subject', 'collection', 'goal', 'page']) {
    const route = kind + ':los_' + 'a'.repeat(32);
    assert.equal(normalizeRoute('#' + route), route);
  }
});

test('retired and malformed routes return home rather than redirecting to the retired workspace', () => {
  for (const route of ['', '#page', '#records', '#unknown', '#area:invalid', '#__proto__']) {
    assert.equal(normalizeRoute(route), 'home');
  }
});

test('local filter is available only on views which consume query state', () => {
  assert.equal(viewSupportsFilter('calendar'),true);
  for (const route of ['today', 'tasks', 'inbox', 'projects', 'journal', 'finance', 'integrations', 'automations', 'project:example', 'subject:example', 'week', 'collection:example', 'routines', 'metrics', 'daily-plans', 'weekly-plans', 'reviews', 'decisions']) {
    assert.equal(viewSupportsFilter(route), true, route);
  }
  for (const route of ['home', 'areas', 'collections', 'completed', 'activity', 'area:example']) {
    assert.equal(viewSupportsFilter(route), false, route);
  }
});

test('legacy tasks URL is the filters view and search is a top-level route', () => {
  assert.equal(normalizeRoute('#tasks'), 'tasks');
  assert.equal(getRouteTitle('tasks'), 'Filters & Labels');
  assert.equal(normalizeRoute('#search'), 'search');
});


test('index routes stay compatible but areas, projects and goals are not ordinary navigation entries', () => {
  const routes = [...quickNavigation, ...workspaceNavigation].map(([id]) => id);
  for (const id of ['areas', 'projects', 'goals']) {
    assert.equal(routes.includes(id), false);
    assert.equal(normalizeRoute('#' + id), id);
  }
  assert.equal(routes.includes('home'), true);
  for (const id of ['pages', 'collections']) {
    assert.equal(routes.includes(id), false);
    assert.ok(![...primaryNavigation, ...secondaryNavigation].some(([route]) => route === id));
    assert.equal(normalizeRoute('#' + id), id);
  }
});

test('Browse is a distinct catalog route, not Overview or a filterable task list', () => {
  assert.equal(normalizeRoute('#browse'), 'browse');
  assert.equal(getRouteTitle('browse'), 'Browse');
  assert.equal(viewSupportsFilter('browse'), false);
  assert.equal(quickNavigation.some(([id]) => id === 'browse'), false);
});

test('Finance and Habits are quick links, legacy routes remain addressable only by URL', () => {
  const links = [...primaryNavigation, ...secondaryNavigation].map(([id]) => id);
  for (const route of ['finance', 'habits']) {
    assert.equal(quickNavigation.filter(([id]) => id === route).length, 1);
    assert.equal(links.filter(id => id === route).length, 1);
  }
  for (const route of ['routines','metrics','daily-plans','weekly-plans','reviews','decisions','integrations','automations']) {
    assert.equal(links.includes(route), false);
    assert.equal(normalizeRoute('#' + route), route);
  }
});
