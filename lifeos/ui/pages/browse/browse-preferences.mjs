const KEY = 'lifeos.browse.groups';
const GROUPS = ['favorites', 'areas', 'projects', 'goals', 'more'];

export function readBrowseGroups(storage) {
  try {
    const value = JSON.parse((storage ?? globalThis.localStorage).getItem(KEY) || '{}');
    return Object.fromEntries(
      GROUPS.filter((group) => typeof value?.[group] === 'boolean').map((group) => [
        group,
        value[group],
      ]),
    );
  } catch {
    return {};
  }
}

export function readBrowseGroup(group, storage) {
  return readBrowseGroups(storage)[group] !== false;
}

export function writeBrowseGroup(group, open, storage) {
  if (!GROUPS.includes(group) || typeof open !== 'boolean') return;
  try {
    const target = storage ?? globalThis.localStorage;
    target.setItem(KEY, JSON.stringify({ ...readBrowseGroups(target), [group]: open }));
  } catch {
    // A presentation preference must not block opening a group.
  }
}

export function clampBrowseScroll(position, scrollHeight, viewportHeight) {
  if (!Number.isFinite(position)) return 0;
  return Math.max(0, Math.min(position, Math.max(0, scrollHeight - viewportHeight)));
}
