import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTasksBySection } from './ui/entities/task/tree.mjs';
import { taskMoveActions, taskSectionViews } from './ui/features/task-sections/order-actions.mjs';

const row = (id, data = {}) => ({ id, title: id, data });

test('move commands use the displayed roots and stop at either edge, ignoring nested rows', () => {
  const tasks = [
    row('a', { position: 100 }),
    row('b', { position: 200 }),
    row('child', { parent_id: 'a', position: 150 }),
    row('c', { position: 300 }),
  ];
  const groups = groupTasksBySection(tasks.reverse(), []);
  const { views, destinations } = taskSectionViews(groups, 'manual', true);
  const moves = [];
  const commands = views[0].tree.roots.map((_, index) =>
    taskMoveActions(views[0], index, destinations, (...args) => moves.push(args)),
  );
  assert.deepEqual(
    commands.map((actions) => actions.map(({ label }) => label)),
    [['Move task down'], ['Move task up', 'Move task down'], ['Move task up']],
  );
  for (const command of commands.flat()) command.onSelect();
  assert.deepEqual(moves, [
    ['a', 'unsectioned', 'c'],
    ['b', 'unsectioned', 'a'],
    ['b', 'unsectioned', null],
    ['c', 'unsectioned', 'b'],
  ]);
});

test('same-name destinations stay distinct and omit the current, legacy and cyclic sections', () => {
  const sections = [
    { id: 'a', title: 'Same' },
    { id: 'b', title: 'Same' },
    { id: 'c', title: 'Cyclic' },
  ];
  const groups = groupTasksBySection(
    [
      row('one', { section_id: 'a' }),
      row('two', { section_id: 'c', parent_id: 'two' }),
      row('legacy', { section: 'Legacy' }),
    ],
    sections,
  );
  const { views, destinations } = taskSectionViews(groups, 'manual', true);
  assert.deepEqual(
    [...destinations],
    [
      ['unsectioned', 'Unsectioned'],
      ['a', 'Same · a'],
      ['b', 'Same · b'],
    ],
  );
  const moves = [];
  const commands = taskMoveActions(views[1], 0, destinations, (...args) => moves.push(args));
  assert.deepEqual(
    commands.map(({ label }) => label),
    ['Move to Unsectioned', 'Move to Same · b'],
  );
  commands[1].onSelect();
  assert.deepEqual(moves, [['one', 'b']]);
  assert.equal(taskSectionViews(groups, 'title', false).destinations.size, 0);
});

test('preparing all row menus does not sort the same section again', () => {
  let reads = 0;
  const rows = Array.from({ length: 300 }, (_, index) =>
    row(String(index), {
      get position() {
        reads++;
        return 300 - index;
      },
    }),
  );
  const { views, destinations } = taskSectionViews(groupTasksBySection(rows, []), 'manual', true);
  assert.ok(reads > 0);
  const afterSort = reads;
  const actions = views[0].tree.roots.flatMap((_, index) =>
    taskMoveActions(views[0], index, destinations, assert.fail),
  );
  assert.equal(actions.length, 2 * rows.length - 2);
  assert.equal(reads, afterSort);
});
