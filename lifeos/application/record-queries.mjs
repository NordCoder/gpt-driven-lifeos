import { AUTOMATION_FILTERS, validAutomationFilter } from '../automation.mjs';
import { INTEGRATION_FILTERS, validIntegrationFilter } from '../integrations.mjs';
import { only, fail, id, string, validateData } from '../schema.mjs';
import { own } from '../persistence/identity.mjs';
import { all } from '../persistence/d1.mjs';
import { withInlineNotes, inlineNote } from '../persistence/note-bodies.mjs';
import { columns, requireRecord, toRecord } from '../persistence/records.mjs';
import { requireKind } from '../domain/record-validation.mjs';
import { limitOf, page } from '../persistence/pagination.mjs';
import { NOTE_SCOPE_FIELDS, NOTE_SCOPES } from '../domain/journal.mjs';

/** Apply the primary-note-space predicate before the page limit. Legacy list
 * filters retain their original meaning, including broad contextual links. */
async function appendNoteScope(db, args, clauses, bind) {
  const hasScope = own(args, 'note_scope'),
    hasOwner = own(args, 'note_owner_id');
  if (!hasScope && !hasOwner) return;
  if (
    !['JournalEntry', 'NoteFolder'].includes(args.kind) ||
    !hasScope ||
    !NOTE_SCOPES.includes(args.note_scope)
  )
    throw fail('INVALID_ARGUMENT', 'note_scope');
  if ((args.note_scope === 'journal') === hasOwner) throw fail('INVALID_ARGUMENT', 'note_owner_id');
  for (const scope of NOTE_SCOPE_FIELDS) {
    const column = scope.data ? "json_extract(data_json,'$." + scope.field + "')" : scope.field;
    if (scope.type === args.note_scope) {
      const owner = id(args.note_owner_id, 'note_owner_id');
      await requireRecord(db, owner, scope.target, 'note_owner_id');
      clauses.push(column + '=?');
      bind.push(owner);
      return;
    }
    clauses.push(column + ' IS NULL');
  }
}

// The inspector needs one level in both directions. Join the active anchor
// before pagination so an archived or missing task also hides its relatives.
function listSource(args, access, bind) {
  if (!own(args, 'task_context_id')) return 'lifeos_records f';
  only(args, ['kind', 'task_context_id', 'full', 'limit', 'cursor']);
  if (!access || args.kind !== 'Task' || args.full !== true)
    throw fail('INVALID_ARGUMENT', 'task_context_id');
  bind.push(id(args.task_context_id, 'task_context_id'));
  // Keep the one-row lookup on the outside of SQLite's nested loop. Otherwise
  // it can look up the same anchor again for every candidate on the page.
  return `(
    SELECT id AS task_id, json_extract(data_json,'$.parent_id') AS parent_id
    FROM lifeos_records WHERE id=? AND kind='Task' AND archived_at IS NULL
    LIMIT 1
  ) focus CROSS JOIN lifeos_records f ON f.id=focus.task_id OR f.id=focus.parent_id
    OR json_extract(f.data_json,'$.parent_id')=focus.task_id`;
}

export async function listRecords(db, args, access) {
  only(args, [
    'kind',
    'area_id',
    'project_id',
    'collection_id',
    'section_id',
    'task_context_id',
    'exact_task_scope',
    'subject_id',
    'note_scope',
    'note_owner_id',
    'note_index',
    'favorites_only',
    'include_archived',
    'archived_only',
    'query',
    'cursor',
    'limit',
    'full',
    'plan_date',
    'plan_id',
    ...Object.keys(INTEGRATION_FILTERS),
    ...Object.keys(AUTOMATION_FILTERS),
  ]);
  const clauses = [],
    bind = [];
  const source = listSource(args, access, bind);
  if (own(args, 'exact_task_scope')) {
    if (!access || args.kind !== 'Task' || args.full !== true || args.exact_task_scope !== true)
      throw fail('INVALID_ARGUMENT', 'exact_task_scope');
    // For parent selection every absent link must also be absent on the candidate.
    // Supplied links use the regular validated filters below.
    if (!own(args, 'project_id')) clauses.push('project_id IS NULL');
    if (!own(args, 'area_id')) clauses.push('area_id IS NULL');
    if (!own(args, 'subject_id')) clauses.push("json_extract(data_json,'$.subject_id') IS NULL");
  }
  await appendNoteScope(db, args, clauses, bind);
  if (own(args, 'note_index')) {
    if (
      !access ||
      args.note_index !== true ||
      args.kind !== 'JournalEntry' ||
      args.full !== true ||
      args.favorites_only
    )
      throw fail('INVALID_ARGUMENT', 'note_index');
  }
  if (own(args, 'favorites_only')) {
    if (args.favorites_only !== true || !['JournalEntry', 'NoteFolder'].includes(args.kind))
      throw fail('INVALID_ARGUMENT', 'favorites_only');
    clauses.push("json_extract(data_json,'$.favorite')=1");
  }
  for (const k of ['kind', 'area_id', 'project_id', 'collection_id'])
    if (own(args, k)) {
      clauses.push(k + '=?');
      bind.push(k === 'kind' ? requireKind(args[k]) : id(args[k], k));
    }
  if (own(args, 'section_id')) {
    if (args.kind !== 'Task') throw fail('INVALID_ARGUMENT', 'section_id');
    clauses.push("json_extract(data_json,'$.section_id')=?");
    bind.push(id(args.section_id, 'section_id'));
  }
  if (own(args, 'subject_id')) {
    if (!['Task', 'JournalEntry'].includes(args.kind)) throw fail('INVALID_ARGUMENT', 'subject_id');
    await requireRecord(db, id(args.subject_id, 'subject_id'), 'CollectionRecord', 'subject_id');
    clauses.push("json_extract(data_json,'$.subject_id')=?");
    bind.push(id(args.subject_id, 'subject_id'));
  }
  for (const k of ['include_archived', 'archived_only', 'full'])
    if (own(args, k) && typeof args[k] !== 'boolean') throw fail('INVALID_ARGUMENT', k);
  if (args.archived_only) clauses.push('archived_at IS NOT NULL');
  else if (!args.include_archived) clauses.push('archived_at IS NULL');
  for (const [k, kinds] of Object.entries(INTEGRATION_FILTERS))
    if (own(args, k)) {
      if (!kinds.includes(args.kind) || !validIntegrationFilter(k, args[k]))
        throw fail('INVALID_ARGUMENT', k);
      clauses.push('json_extract(data_json,?)=?');
      bind.push('$.'.concat(k), args[k]);
    }
  for (const [k, kinds] of Object.entries(AUTOMATION_FILTERS))
    if (own(args, k)) {
      if (!kinds.includes(args.kind) || !validAutomationFilter(k, args[k]))
        throw fail('INVALID_ARGUMENT', k);
      clauses.push('json_extract(data_json,?)=?');
      bind.push('$.'.concat(k), args[k]);
    }
  if (own(args, 'query')) {
    clauses.push('instr(title,?)>0');
    bind.push(string(args.query, 'query', 300));
  }
  if (own(args, 'plan_date')) {
    if (!['DailyPlan', 'WeeklyPlan'].includes(args.kind))
      throw fail('INVALID_ARGUMENT', 'plan_date');
    const fld = args.kind === 'DailyPlan' ? 'date' : 'week_start';
    validateData(args.kind, { [fld]: args.plan_date });
    clauses.push('json_extract(data_json,?)=?');
    bind.push('$.'.concat(fld), args.plan_date);
  }
  if (own(args, 'plan_id')) {
    if (args.kind !== 'Task' || own(args, 'plan_date')) throw fail('INVALID_ARGUMENT', 'plan_id');
    const plan = await requireRecord(db, id(args.plan_id, 'plan_id'), null, 'plan_id');
    if (!['DailyPlan', 'WeeklyPlan'].includes(plan.kind) || plan.archived_at)
      throw fail('INVALID_REFERENCE', 'plan_id');
    clauses.push('id IN (SELECT value FROM json_each(?))');
    bind.push(JSON.stringify(plan.data.task_ids ?? []));
  }
  if (own(args, 'cursor') && args.cursor !== null) {
    clauses.push('id>?');
    bind.push(id(args.cursor, 'cursor'));
  }
  if (access && (!args.kind || ['JournalEntry', 'NoteFolder'].includes(args.kind))) {
    clauses.push(access.list.sql);
    bind.push(...access.list.bind);
  }
  // Keep large Markdown bodies out of the D1 response when loading navigation.
  const metadataOnly = args.favorites_only || args.note_index;
  const projection = metadataOnly
    ? columns.replace('data_json', "json_remove(data_json, '$.body', '$.tags') AS data_json")
    : columns;
  const limit = limitOf(args.limit);
  const query = `SELECT ${projection} FROM ${source} ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''} ORDER BY id LIMIT ?`;
  const includeNotes = args.full && !metadataOnly && (!args.kind || args.kind === 'JournalEntry');
  const rows = await all(db, includeNotes ? withInlineNotes(query, Boolean(access)) : query, [
    ...bind,
    limit + 1,
  ]);
  const records = await Promise.all(
    rows.map((row) => {
      const record = toRecord(row);
      if (includeNotes) return inlineNote(record, row);
      if (args.note_index) return { ...record, body_omitted: true };
      if (args.full) return record;
      const { data, ...summary } = record;
      return summary;
    }),
  );
  return page(
    records,
    limit,
    (r) => r,
    (r) => r.id,
  );
}
