import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectMetrics } from './ui/pages/projects/project-metrics.mjs';

const task = (status, extra = {}) => ({ data: { status }, ...extra });
test('project progress excludes cancelled and archived tasks and accepts legacy completion states', () => {
  const rows = [task('todo'), task('Done'), task('completed'), task('Cancelled'), task('todo', {archived_at:'date'})];
  assert.deepEqual(projectMetrics(rows), { open:1, done:2, cancelled:1, progress:67, manual:false });
  assert.equal(projectMetrics([task('cancelled')]).progress, 0);
});
test('partial task sources cannot imply complete progress, but manual progress stays explicit', () => {
  assert.deepEqual(projectMetrics([task('done')], undefined, true), { open:0, done:1, cancelled:0, progress:null, manual:false });
  assert.equal(projectMetrics([], 25, true).progress, 25);
  assert.equal(projectMetrics([], 0, true).manual, true);
});
