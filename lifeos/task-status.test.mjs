import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDoneStatus, isOpenTask, isTaskCancelled, isTaskDone } from './domain/task-status.mjs';

test('legacy completion aliases and cancelled tasks remain distinct for recurrence and filters', () => {
  for (const [status, done, cancelled] of [
    ['done', true, false],
    ['COMPLETED', true, false],
    ['Cancelled', false, true],
    ['blocked', false, false],
    ['waiting', false, false],
    [undefined, false, false],
    ['custom status', false, false],
  ]) {
    const row = { data: { status } };
    assert.equal(isDoneStatus(status), done);
    assert.equal(isTaskDone(row), done);
    assert.equal(isTaskCancelled(row), cancelled);
    assert.equal(isOpenTask(row), !done && !cancelled);
    const archived = { ...row, archived_at: '2026-12-19T13:00:00Z' };
    assert.equal(isTaskDone(archived), done);
    assert.equal(isOpenTask(archived), false);
  }
  assert.equal(isOpenTask(null), false);
});
