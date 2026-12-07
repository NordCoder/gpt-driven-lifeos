import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalProgress, organizeArea } from './ui/entities/goal/progress.mjs';
import { presetLayout } from './ui/presets.mjs';

test('goals and projects retain ownership without duplication or hidden completed goals', () => {
  const goal = { id: 'g', title: 'Goal', area_id: 'a', data: { status: 'completed' } };
  const project = (id, area_id, goal_id, archived_at) => ({
    id, title: id, area_id, data: { goal_id }, archived_at,
  });
  const result = organizeArea('a', {
    Goal: [goal, { ...goal, id: 'other', area_id: 'b' }],
    Project: [
      project('linked', 'a', 'g'),
      project('inherited', null, 'g'),
      project('independent', 'a', null),
      project('foreign', 'b', 'g'),
      project('archived', 'a', 'g', '2026-01-01'),
      project('standalone', null, null),
    ],
  });
  assert.equal(result.goals.length, 1);
  assert.deepEqual(result.goals[0].projects.map((row) => row.id), ['inherited', 'linked']);
  assert.deepEqual(result.independentProjects.map((row) => row.id), ['independent']);
});

test('goal progress preserves explicit zero and does not invent an unknown percentage', () => {
  assert.equal(goalProgress({ data: { progress: 0 } }), 0);
  assert.equal(goalProgress({ data: { progress: 67.5 } }), 67.5);
  assert.equal(goalProgress({ data: { status: 'completed' } }), 100);
  assert.equal(goalProgress({ data: { status: 'active' } }), null);
  assert.equal(goalProgress({ data: { progress: 101 } }), null);
  const [block] = presetLayout('goals');
  assert.equal(block.source.kind, 'Goal');
  assert.equal(block.type, 'list');
});
