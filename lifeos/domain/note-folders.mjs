import { fail } from '../schema.mjs';
import { requireRecord } from '../persistence/records.mjs';
import { NOTE_SCOPE_FIELDS, vaultScopeOf } from './journal.mjs';

// Folder records are durable markers for logical paths. Legacy note paths
// remain authoritative; no document is manufactured or rewritten by a marker.
export async function validateNoteFolder(db, record, previous) {
  const scope = vaultScopeOf(record);
  const old = previous && vaultScopeOf(previous);
  if (record.title !== record.data.folder.split('/').at(-1))
    throw fail('INVALID_ARGUMENT', 'title');
  if (old && (old.type !== scope.type || old.ownerId !== scope.ownerId))
    throw fail('INVALID_REFERENCE', 'folder.scope');
  if (previous && record.data.folder.startsWith(previous.data.folder + '/'))
    throw fail('INVALID_REFERENCE', 'folder');
  const links = NOTE_SCOPE_FIELDS.filter(({ field, data }) => (data ? record.data : record)[field] != null);
  // A folder has one explicit owner, not inherited secondary context.
  if (links.length > 1) throw fail('INVALID_REFERENCE', 'folder.scope');
  if (scope.ownerId && !record.archived_at) {
    const target = NOTE_SCOPE_FIELDS.find(({ type }) => type === scope.type).target;
    const owner = await requireRecord(db, scope.ownerId, target, 'folder.scope');
    if (owner.archived_at) throw fail('INVALID_STATE', 'folder.scope');
  }
}

export function scopePredicate(scope) {
  const clauses = [];
  const bind = [];
  for (const { type, field, data } of NOTE_SCOPE_FIELDS) {
    const column = data ? "json_extract(f.data_json,'$." + field + "')" : 'f.' + field;
    if (type === scope.type) {
      clauses.push(column + '=?');
      bind.push(scope.ownerId);
      break;
    }
    clauses.push(column + ' IS NULL');
  }
  return { sql: clauses.join(' AND '), bind };
}

// Checked in the SAME SQL write as the revision and the audit batch.
// Concurrent changes cannot create duplicate explicit paths or rename/archive
// a folder that already contains descendants. No LIKE wildcard ambiguity.
export function noteFolderGuard(record, previous) {
  if (record.kind !== 'NoteFolder') return { sql: '', bind: [] };
  const scope = vaultScopeOf(record);
  const predicate = scopePredicate(scope);
  const path = "json_extract(f.data_json,'$.folder')";
  const bind = [];
  let sql = '';
  if (!record.archived_at) {
    if (scope.ownerId) {
      sql += ' AND EXISTS (SELECT 1 FROM lifeos_records o WHERE o.id=? AND o.archived_at IS NULL)';
      bind.push(scope.ownerId);
    }
    sql += " AND NOT EXISTS (SELECT 1 FROM lifeos_records f WHERE f.kind='NoteFolder' AND f.archived_at IS NULL AND f.id<>? AND " + predicate.sql + ' AND ' + path + '=?)';
    bind.push(record.id, ...predicate.bind, record.data.folder);
  }
  if (previous && !previous.archived_at && (record.archived_at || previous.data.folder !== record.data.folder)) {
    const old = previous.data.folder;
    sql += " AND NOT EXISTS (SELECT 1 FROM lifeos_records f WHERE f.kind IN ('JournalEntry','NoteFolder') AND f.archived_at IS NULL AND f.id<>? AND " + predicate.sql + ' AND (' + path + '=? OR substr(' + path + ',1,length(?)+1)=?||\'/\'))';
    bind.push(record.id, ...predicate.bind, old, old, old);
    if (!record.archived_at) {
      // Renaming/moving must not merge into a path implied by another note.
      const next = record.data.folder;
      sql += " AND NOT EXISTS (SELECT 1 FROM lifeos_records f WHERE f.kind IN ('JournalEntry','NoteFolder') AND f.archived_at IS NULL AND f.id<>? AND " + predicate.sql + ' AND (' + path + '=? OR substr(' + path + ',1,length(?)+1)=?||\'/\'))';
      bind.push(record.id, ...predicate.bind, next, next, next);
    }
  }
  return { sql, bind };
}
