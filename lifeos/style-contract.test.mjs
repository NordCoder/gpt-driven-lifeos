import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLifeOSStyles, styleSources } from '../scripts/lifeos-styles.mjs';
import { buildLifeOSUI } from '../scripts/lifeos-ui-build.mjs';

test('style sources are unique and tokens precede component declarations', () => {
  assert.equal(new Set(styleSources).size, styleSources.length);
  assert.equal(styleSources[0], 'shared/styles/tokens/palette.css');
  assert.equal(styleSources[1], 'shared/styles/tokens/theme.css');
  assert.equal(styleSources.includes('react-app.css'), false);
});

test('theme references resolve, and study progress keeps its original color', async () => {
  const css = await readLifeOSStyles();
  const tokens = new Map([...css.matchAll(/(--[\w-]+):\s*([^;{}]+);/g)].map((match) => [match[1], match[2].trim()]));
  const resolve = (name, visited = new Set()) => {
    assert.ok(tokens.has(name), 'undefined token: ' + name);
    assert.ok(!visited.has(name), 'cyclic token: ' + name);
    const value = tokens.get(name);
    return value.replace(/var\((--[\w-]+)\)/g, (_, key) => resolve(key, new Set([...visited, name])));
  };
  for (const match of css.matchAll(/var\((--[\w-]+)\)/g)) resolve(match[1]);
  assert.equal(resolve('--color-study-warning-text'), '#f0cb7f');
  assert.match(css, /\.study-state-progress\s*\{[^}]*color:\s*var\(--color-study-warning-text\)/);
});

test('production UI build includes both local CSS module classes and shared theme', async () => {
  const { js, css } = await buildLifeOSUI();
  assert.ok(js.length > 0);
  assert.match(css, /--color-accent:/);
  assert.match(css, /text-align:center;padding:17vh/);
  assert.match(css, /text-decoration:none/);
  assert.doesNotMatch(js, /EmptyState\.module\.css/);
});
