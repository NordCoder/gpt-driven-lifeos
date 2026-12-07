import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFilter, sanitizeSavedFilters } from './ui/features/task-filters/saved-filters.mjs';
import { filterTasks } from './ui/features/task-filters/filter-model.mjs';

test('saved filters validate preferences and combine status, date, label and priority', () => {
  const settings = normalizeFilter({ mode: 'today', status: 'WAITING', label: 'study', priority: 'high' });
  const filters = sanitizeSavedFilters([{ id: 'one', name: ' Today study ', settings, favorite: true }, null]);
  assert.equal(filters.length, 1);
  assert.equal(filters[0].name, 'Today study');
  assert.equal(filters[0].settings.status, 'waiting');
  const task = { id: 'a', data: { status: 'waiting', labels: 'study', priority: 'high', due_date: '2026-12-08' } };
  assert.deepEqual(filterTasks([task], { ...settings, today: '2026-12-08' }), [task]);
  assert.deepEqual(filterTasks([task], { ...settings, priority: 'low', today: '2026-12-08' }), []);
});
