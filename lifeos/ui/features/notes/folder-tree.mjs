import {
  MAX_FOLDER_MOVE_RECORDS,
  relocatedFolderPath,
  validFolder,
} from '../../../domain/journal.mjs';

const names = new Intl.Collator(undefined, { numeric: true });

export function buildFolderTree(
  notes,
  folders,
  sort = 'name',
  snapshotLocks = [],
  partial = false,
) {
  const root = { path: '', name: '', marker: null, children: [], notes: [] };
  const nodes = new Map([['', root]]);
  function ensure(path) {
    if (nodes.has(path)) return nodes.get(path);
    const parts = path.split('/');
    const name = parts.pop();
    const parent = ensure(parts.join('/'));
    const node = { path, name, marker: null, children: [], notes: [] };
    parent.children.push(node);
    nodes.set(path, node);
    return node;
  }
  for (const folder of folders) {
    if (!folder.archived_at && validFolder(folder.data?.folder))
      ensure(folder.data.folder).marker = folder;
  }
  for (const note of notes) {
    if (note.archived_at) continue;
    const path = note.data?.folder;
    ensure(validFolder(path) ? path : '').notes.push(note);
  }
  // Local mutations can empty or repopulate an implicit protected folder.
  // Missing rows only prove absence in a complete, unlocked index.
  const locks = snapshotLocks.map((lock) => {
    if (lock.locked || (partial && !nodes.has(lock.path))) return lock;
    const archived = !nodes.has(lock.path);
    return archived === Boolean(lock.archived) ? lock : { ...lock, archived };
  });
  for (const lock of locks)
    if (!lock.archived && validFolder(lock.path)) ensure(lock.path).privacy = lock;
  const byName = (a, b) => names.compare(a.title, b.title) || a.id.localeCompare(b.id);
  const paths = [];
  function order(node) {
    node.children.sort((a, b) => names.compare(a.name, b.name) || a.path.localeCompare(b.path));
    node.notes.sort((a, b) => {
      if (sort === 'date')
        return (b.data.date || '').localeCompare(a.data.date || '') || byName(a, b);
      if (sort === 'updated')
        return (b.updated_at || '').localeCompare(a.updated_at || '') || byName(a, b);
      return byName(a, b);
    });
    for (const child of node.children) {
      paths.push(child.path);
      order(child);
    }
  }
  order(root);
  return { root, nodes, locks, paths };
}

export function folderPath(parent, name) {
  const leaf = name.trim();
  if (!leaf || leaf.includes('/')) return null;
  const path = parent ? parent + '/' + leaf : leaf;
  return validFolder(path) ? path : null;
}

export function folderParent(path) {
  return path.split('/').slice(0, -1).join('/');
}

export function emptyFolder(node) {
  return Boolean(node?.marker && !node.notes.length && !node.children.length);
}

// Inspect hidden descendants too. A dirty document or an oversized branch
// blocks moving each ancestor, while sibling folders remain independent.
export function blockedFolderMoves(tree, isDirty) {
  const blocked = new Set();
  function visit(node) {
    let count = node.notes.length + Number(Boolean(node.marker));
    let dirty =
      (node.marker && isDirty(node.marker.id)) || node.notes.some((note) => isDirty(note.id));
    for (const child of node.children) {
      count += visit(child);
      dirty ||= blocked.has(child.path);
    }
    if (dirty || count > MAX_FOLDER_MOVE_RECORDS) blocked.add(node.path);
    return count;
  }
  for (const child of tree.root.children) visit(child);
  return blocked;
}

export function subtreeMembers(node) {
  if (!node) return [];
  const records = [...(node.marker ? [node.marker] : []), ...node.notes];
  for (const child of node.children) records.push(...subtreeMembers(child));
  return records;
}

export function planFolderMove(tree, source, destination, isDirty = () => false) {
  if (!tree.nodes.has(source) || tree.nodes.has(destination)) return null;
  const records = subtreeMembers(tree.nodes.get(source));
  if (
    !records.length ||
    records.length > MAX_FOLDER_MOVE_RECORDS ||
    records.some(
      (record) =>
        isDirty(record.id) || !relocatedFolderPath(record.data.folder, source, destination),
    )
  )
    return null;
  return folderMembers(records);
}

export function matchesFolderSnapshot(records, members) {
  if (records.length !== members.length) return false;
  const byId = new Map(members.map((item) => [item.id, item]));
  return records.every((record) => {
    const item = byId.get(record.id);
    return (
      item?.expected_revision === record.revision &&
      item.kind === record.kind &&
      item.folder === record.data.folder
    );
  });
}

export function folderMembers(records) {
  return records
    .map((record) => ({
      id: record.id,
      expected_revision: record.revision,
      kind: record.kind,
      folder: record.data.folder,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
