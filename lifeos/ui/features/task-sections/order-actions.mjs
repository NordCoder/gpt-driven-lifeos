import { buildTaskTree, taskSortComparator } from '../../entities/task/tree.mjs';
import { canOrderRoot, canOrderSection } from './order-model.mjs';

// Use the same sorted roots for display and movement. Rebuilding the tree in
// each row's menu made a single render sort the entire section once per task.
export function taskSectionViews(groups, sort, orderAvailable) {
  const compare = taskSortComparator(sort);
  const views = Array.from(groups.values(), (section) => ({
    section,
    tree: buildTaskTree(section.rows, compare),
  }));
  const destinations = new Map();
  if (!orderAvailable) return { views, destinations };

  const counts = new Map();
  for (const { section } of views) {
    if (section.record) counts.set(section.title, (counts.get(section.title) || 0) + 1);
  }
  for (const { section, tree } of views) {
    if (!canOrderSection(section, tree)) continue;
    const { key, title } = section;
    const suffix = counts.get(title) > 1 ? ' · ' + key.slice(-8) : '';
    destinations.set(key, key === 'unsectioned' ? 'Unsectioned' : title + suffix);
  }
  return { views, destinations };
}

export function taskMoveActions({ section, tree }, index, destinations, move) {
  const { roots } = tree;
  const row = roots[index];
  if (!canOrderRoot(row, section)) return [];
  const actions = [];
  if (index > 0) {
    actions.push({
      label: 'Move task up',
      onSelect: () => move(row.id, section.key, roots[index - 1].id),
    });
  }
  if (index < roots.length - 1) {
    actions.push({
      label: 'Move task down',
      onSelect: () => move(row.id, section.key, roots[index + 2]?.id || null),
    });
  }
  for (const [key, title] of destinations) {
    if (key !== section.key) {
      actions.push({ label: 'Move to ' + title, onSelect: () => move(row.id, key) });
    }
  }
  return actions;
}
