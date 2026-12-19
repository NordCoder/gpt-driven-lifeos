import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { previewWorkspace } from './application/workspace-preview.mjs';
import { fixture } from './test-fixture.mjs';

const card = (key, scope) => ({
  key,
  title: key,
  type: 'cards',
  source: { kind: 'Task', ...scope },
});
const preview = (db, ...layout) =>
  previewWorkspace(
    db,
    { date: '2026-12-07', time_zone: 'Europe/Moscow', layout },
    { channel: 'mcp' },
  );

test('repeated workspace cards share a single reference check and a single source read per preview', async (t) => {
  const f = fixture();
  t.after(() => f.sqlite.close());
  const area = await f.create('Area', 'Area');
  const scope = { area_id: area.id };
  await f.create('Task', 'First', {}, scope);
  const statements = [];
  const db = {
    prepare(sql) {
      statements.push(sql);
      return f.env.TELEGRAM_COORDINATOR.prepare(sql);
    },
  };
  const cards = ['a', 'b', 'c'].map((key) => card(key, scope));
  const first = await preview(db, ...cards);
  assert.deepEqual(
    first.blocks.map((block) => block.matched_count),
    [1, 1, 1],
  );
  assert.equal(statements.length, 2);
  await f.create('Task', 'Second', {}, scope);
  const second = await preview(db, ...cards);
  assert.deepEqual(
    second.blocks.map((block) => block.matched_count),
    [2, 2, 2],
  );
  assert.equal(statements.length, 4);
  await assert.rejects(preview(db, ...cards, card('bad', { project_id: area.id })), {
    lifeosCode: 'INVALID_REFERENCE',
    field: 'layout.source.project_id',
  });
});

test('the LifeOS service shares public configuration without importing browser features or transport', async () => {
  const result = await build({
    absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
    entryPoints: ['service.mjs'],
    bundle: true,
    packages: 'external',
    platform: 'neutral',
    format: 'esm',
    metafile: true,
    write: false,
  });
  const browserModules = Object.keys(result.metafile.inputs).filter(
    (path) => path.startsWith('ui/') && path !== 'ui/config.mjs',
  );
  assert.deepEqual(browserModules, []);
});
