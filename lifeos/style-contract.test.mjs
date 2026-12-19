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
  assert.match(css, /text-align:center;padding:var\(--space-12\)/);
  assert.match(css, /text-decoration:none/);
  assert.doesNotMatch(js, /EmptyState\.module\.css/);
});

test('premium neutral surfaces and label roles maintain readable contrast', async () => {
  const css = await readLifeOSStyles();
  const tokens = new Map([...css.matchAll(/(--[\w-]+):\s*([^;{}]+);/g)].map((m) => [m[1], m[2].trim()]));
  const resolve = (name) => {
    const value = tokens.get(name);
    assert.ok(value, name);
    const alias = value.match(/^var\((--[\w-]+)\)$/);
    return alias ? resolve(alias[1]) : value;
  };
  const luminance = (hex) => {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
    const channels = hex.slice(1).match(/../g).map((part) => {
      const c = parseInt(part, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const contrast = (a, b) => {
    const values = [luminance(resolve(a)), luminance(resolve(b))].sort((x, y) => y - x);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };
  assert.equal(resolve('--color-canvas'), '#000000');
  assert.equal(resolve('--color-text-primary'), '#f5f5f5');
  for (const role of ['primary', 'secondary', 'muted']) {
    assert.ok(contrast('--color-text-' + role, '--color-canvas') >= 4.5, role);
    assert.ok(contrast('--color-text-' + role, '--color-surface-panel') >= 4.5, role);
  }
  for (const role of ['orange', 'purple', 'blue', 'green', 'pink', 'yellow', 'cyan', 'neutral']) {
    assert.ok(contrast('--color-label-' + role, '--color-surface-panel') >= 4.5, role);
  }
  assert.ok(contrast('--color-action-text', '--color-action-bg') >= 4.5);
  assert.ok(contrast('--color-white', '--color-editor-submit') >= 4.5);
  assert.ok(contrast('--color-white', '--color-editor-submit-hover') >= 4.5);
  const priorities = ['urgent', 'high', 'normal', 'low'].map((role) => '--color-priority-' + role);
  const fixed = priorities.map(resolve);
  assert.equal(new Set(fixed).size, 4);
  for (const token of priorities) assert.ok(contrast(token, '--color-surface-panel') >= 4.5, token);
  const variants = [...css.matchAll(/\[data-accent='(\w+)'\]\s*\{([^}]+)\}/g)];
  assert.equal(variants.length, 9);
  for (const [, name, declarations] of variants) {
    const values = [...declarations.matchAll(/(--[\w-]+):\s*([^;{}]+);/g)];
    assert.deepEqual(values.map((match) => match[1]), [
      '--palette-accent-ink', '--palette-accent-solid', '--palette-accent-hover',
    ]);
    for (const [, key, value] of values) tokens.set(key, value.trim());
    assert.deepEqual(priorities.map(resolve), fixed, name + ' preserves task priorities');
    for (const bg of ['--color-canvas', '--color-surface-panel', '--color-border-strong'])
      assert.ok(contrast('--color-accent', bg) >= 4.5, name + ' text on ' + bg);
    for (const bg of ['--color-action-bg', '--color-editor-submit', '--color-editor-submit-hover', '--color-editor-send'])
      assert.ok(contrast('--color-white', bg) >= 4.5, name + ' button on ' + bg);
  }
});


test('composite search owns a single focus contour and old blue focus overrides are removed', async () => {
  const css = await readLifeOSStyles();
  assert.match(css, /\.search:focus-within\s*\{\s*border-color:\s*var\(--color-focus\);\s*\}/);
  assert.match(css, /\.search input:focus\s*\{\s*outline:\s*none;/);
  assert.doesNotMatch(css, /--color-focus:\s*var\(--palette-blue-/);
});
