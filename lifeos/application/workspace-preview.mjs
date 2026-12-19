import { only, validateData, fail } from '../schema.mjs';
import { requireRecord } from '../persistence/records.mjs';
import { listRecords } from './record-queries.mjs';
import { readWorkspaceBlocks, resolveWorkspaceSource } from '../domain/workspace/sources.mjs';
import { calendarBounds, selectRows, aggregate, groupRows } from '../ui/config.mjs';

// A preview is an ordinary owner-authorized audited read, never a mutation.
export async function previewWorkspace(db, args, access) {
  only(args, ['date', 'time_zone', 'layout'], 'preview');
  validateData('DailyPlan', { date: args.date });
  const { refs } = validateData('WorkspacePage', { layout: args.layout });
  const checked = new Map();
  for (const ref of refs) {
    if (checked.get(ref.id) === ref.kind) continue;
    await requireRecord(db, ref.id, ref.kind, ref.field);
    checked.set(ref.id, ref.kind);
  }
  if (typeof args.time_zone !== 'string' || args.time_zone.length > 100)
    throw fail('INVALID_ARGUMENT', 'time_zone');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: args.time_zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    throw fail('INVALID_ARGUMENT', 'time_zone');
  }
  const dayOf = (value) => {
    if (typeof value !== 'string') return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    if (!Number.isFinite(+d)) return null;
    const parts = Object.fromEntries(formatter.formatToParts(d).map((p) => [p.type, p.value]));
    return parts.year + '-' + parts.month + '-' + parts.day;
  };
  // This local wall-date is used only for calendar bounds, not timestamp conversion.
  const now = new Date(args.date + 'T12:00:00');
  if (!Number.isFinite(+now)) throw fail('INVALID_ARGUMENT', 'date');
  const list = async (source) => {
    const items = [];
    let cursor = null;
    do {
      const result = await listRecords(
        db,
        { ...source, full: true, limit: Math.min(50, 250 - items.length), cursor },
        access,
      );
      items.push(...result.items);
      cursor = result.next_cursor;
    } while (cursor && items.length < 250);
    return { items, partial: !!cursor };
  };
  const bounds = calendarBounds(now);
  const sources = await readWorkspaceBlocks(args.layout, (source) =>
    resolveWorkspaceSource(source, list, bounds),
  );
  const blocks = sources.map(({ block, result }) => {
    if (block.type === 'text')
      return { key: block.key, type: block.type, coverage: 'not_applicable' };
    if (result.error)
      return { key: block.key, type: block.type, coverage: 'error', error: result.error };
    const rows = selectRows(result.items, block, now, dayOf);
    return {
      key: block.key,
      type: block.type,
      coverage: result.partial ? 'partial' : 'complete',
      source_count: result.items.length,
      matched_count: rows.length,
      ...(result.noPlan ? { no_plan: true } : {}),
      ...(block.type === 'cards' ? { aggregate: aggregate(rows, block) } : {}),
      ...(['board', 'chart'].includes(block.type)
        ? { group_count: groupRows(rows, block, dayOf).length }
        : {}),
    };
  });
  return {
    date: args.date,
    time_zone: formatter.resolvedOptions().timeZone,
    valid: true,
    blocks,
    complete: blocks.every((b) => !['error', 'partial'].includes(b.coverage)),
  };
}
