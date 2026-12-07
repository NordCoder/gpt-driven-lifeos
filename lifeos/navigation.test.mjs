import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getRouteTitle, normalizeRoute, primaryNavigation, secondaryNavigation } from './ui/app/navigation.mjs';

test('navigation accepts all supported routes and record details', () => {
  for (const [id, title] of [...primaryNavigation, ...secondaryNavigation]) {
    assert.equal(normalizeRoute('#' + id), id);
    assert.equal(getRouteTitle(id), title);
  }
  assert.equal(normalizeRoute('#finance'), 'finance');
  for (const kind of ['area', 'project', 'subject', 'collection']) {
    const route = kind + ':los_' + 'a'.repeat(32);
    assert.equal(normalizeRoute('#' + route), route);
  }
});

test('retired and malformed routes return home rather than redirecting to the retired workspace', () => {
  for (const route of ['', '#page', '#records', '#unknown', '#area:invalid', '#__proto__']) {
    assert.equal(normalizeRoute(route), 'home');
  }
});
