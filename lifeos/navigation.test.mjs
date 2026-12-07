import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getRouteTitle, normalizeRoute, primaryNavigation, secondaryNavigation, viewSupportsFilter } from './ui/app/navigation.mjs';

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
  for (const route of ['today', 'tasks', 'inbox', 'projects', 'journal', 'finance', 'integrations', 'automations', 'project:example', 'subject:example']) {
    assert.equal(viewSupportsFilter(route), true, route);
  }
  for (const route of ['home', 'week', 'calendar', 'areas', 'collections', 'completed', 'activity', 'area:example', 'collection:example']) {
    assert.equal(viewSupportsFilter(route), false, route);
  }
});

test('legacy tasks URL is the filters view and search is a top-level route', () => {
  assert.equal(normalizeRoute('#tasks'), 'tasks');
  assert.equal(getRouteTitle('tasks'), 'Filters & Labels');
  assert.equal(normalizeRoute('#search'), 'search');
});
