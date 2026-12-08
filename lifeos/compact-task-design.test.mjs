import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTasksBySection } from './ui/entities/task/tree.mjs';

test('unsectioned task group precedes all configured sections, including when empty', () => {
  const section = { id: 's', title: 'Study', data: {} };
  const sections = [section, { id: 't', title: 'Other', data: {} }];
  const empty = groupTasksBySection([], sections);
  assert.deepEqual([...empty.keys()], ['unsectioned', 's', 't']);
  assert.deepEqual(empty.get('unsectioned').rows, []);
  const root = { id: 'root', title: 'Parent', data: { section_id: 's' } };
  const child = { id: 'child', title: 'Child', data: { parent_id: 'root' } };
  const unsectioned = { id: 'plain', title: 'Plain', data: {} };
  const grouped = groupTasksBySection([root, child, unsectioned], sections);
  assert.deepEqual([...grouped.keys()], ['unsectioned', 's', 't']);
  assert.deepEqual(grouped.get('unsectioned').rows, [unsectioned]);
  assert.deepEqual(grouped.get('s').rows, [root, child]);
});
