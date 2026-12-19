/** @typedef {import('./contracts.ts').ApiOperation} ApiOperation */
/** @typedef {import('./contracts.ts').ApiArgs<ApiOperation>} ApiArgs */
/** @typedef {import('./contracts.ts').ApiArgs<'move_tree'>} MoveArgs */
/** @typedef {import('./contracts.ts').ApiArgs<'move_note_folder' | 'archive_note_folder'>} FolderArgs */

/**
 * Some receipts carry just an ID. Check every identity field that is present.
 * @param {unknown} row
 * @param {{ id?: string, kind?: string, expected_revision?: number }} expected
 * @returns {row is { id: string }}
 */
function matchesRecord(row, { id, kind, expected_revision }) {
  if (!row || typeof row !== 'object' || !('id' in row)) return false;
  if (typeof row.id !== 'string' || !row.id || (id !== undefined && row.id !== id)) return false;
  if (kind && 'kind' in row && row.kind !== kind) return false;
  return (
    !('revision' in row) ||
    (typeof row.revision === 'number' &&
      Number.isSafeInteger(row.revision) &&
      row.revision > 0 &&
      (expected_revision === undefined || row.revision === expected_revision + 1))
  );
}

/**
 * Verify identity before consuming the mutation marker. The editor may also
 * check the saved fields (e.g. the returned Markdown digest).
 * @param {ApiOperation} operation
 * @param {ApiArgs} args
 * @param {{ record?: unknown, records?: unknown }} payload
 */
export function matchesRecordReceipt(operation, args, payload) {
  const target =
    'id' in args &&
    typeof args.id === 'string' &&
    'expected_revision' in args &&
    typeof args.expected_revision === 'number'
      ? { id: args.id, expected_revision: args.expected_revision }
      : null;

  switch (operation) {
    case 'create':
      return 'kind' in args && matchesRecord(payload.record, { kind: args.kind });
    case 'update':
    case 'archive':
    case 'restore':
      return target !== null && matchesRecord(payload.record, target);
    case 'note_replace':
      return target !== null && matchesRecord(payload.record, { ...target, kind: 'JournalEntry' });
    case 'complete_tree':
    case 'restore_tree':
    case 'move_tree':
    case 'move_note_folder':
    case 'archive_note_folder':
      break;
    default:
      return true;
  }

  const rows = payload.records;
  if (!Array.isArray(rows) || !rows.length) return false;
  /** @type {Map<string, unknown>} */
  const records = new Map();
  for (const row of rows) {
    if (!matchesRecord(row, {}) || records.has(row.id)) return false;
    records.set(row.id, row);
  }

  if (operation === 'move_note_folder' || operation === 'archive_note_folder') {
    // Every note and folder in the snapshot is revised, in no prescribed order.
    const { members } = /** @type {FolderArgs} */ (args);
    return (
      Array.isArray(members) &&
      records.size === members.length &&
      members.every((member) => matchesRecord(records.get(member.id), member))
    );
  }

  // Completion and undo may affect only descendants. A move always revises its root.
  if (!target) return false;
  if (operation === 'move_tree') {
    if (!records.has(target.id)) return false;
    // The branch can include additional descendants. Every sibling with an
    // explicit rank is also a revision-checked write in the same transaction.
    const { sibling_positions: siblings } = /** @type {MoveArgs} */ (args);
    if (
      siblings !== undefined &&
      (!Array.isArray(siblings) ||
        !siblings.every((sibling) => sibling && matchesRecord(records.get(sibling.id), sibling)))
    )
      return false;
  }
  return rows.every((row) =>
    matchesRecord(row, row.id === target.id ? { ...target, kind: 'Task' } : { kind: 'Task' }),
  );
}
