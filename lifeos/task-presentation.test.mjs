import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelColor, taskDates, taskLabels, taskPriority } from './ui/entities/task/presentation.mjs';
import { completionExitDelay } from './ui/features/task-mutations/completion-motion.mjs';

test('task metadata omits empty labels and normalizes duplicate labels', () => {
  assert.deepEqual(taskLabels(' work, , study, work '), ['work', 'study']);
  assert.deepEqual(taskLabels(null), []);
  assert.equal(labelColor('Study'), labelColor('study'));
  assert.equal(labelColor('e\u0301'), labelColor('é'));
  assert.equal(taskPriority('arbitrary'), 'normal');
});

test('deadline and schedule are independent; past schedule is not overdue', () => {
  assert.deepEqual(taskDates({}), []);
  const dates = taskDates({ due_date: '2000-01-03', scheduled_at: '2000-01-02T12:00:00Z' });
  assert.equal(dates.length, 2);
  assert.equal(dates[0].key, 'deadline');
  assert.equal(dates[0].tone, 'overdue');
  assert.equal(dates[1].key, 'scheduled');
  assert.equal(dates[1].tone, 'far');
});

test('reduced motion skips exit delay', () => {
  assert.equal(completionExitDelay(true), 0);
  assert.equal(completionExitDelay(false), 180);
});
