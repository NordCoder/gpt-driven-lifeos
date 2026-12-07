import { KINDS } from '../../../schema.mjs';
import { calendarBounds, validateLayout } from '../../config.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { LifeOSApiError } from '../../shared/api/client.mjs';

export function chooseHomePage(pages, partial) {
  const candidates = pages.filter((page) => !page.archived_at && page.data?.show_on_home === true);
  return {
    page: !partial && candidates.length === 1 ? candidates[0] : null,
    conflict: candidates.length > 1,
    partial,
  };
}

export async function resolveSource(source, list, now) {
  if (!source.plan_scope) return list(source);
  const daily = source.plan_scope === 'daily';
  const bounds = calendarBounds(now);
  const plans = await list({
    kind: daily ? 'DailyPlan' : 'WeeklyPlan',
    plan_date: daily ? bounds.today : bounds.weekStart,
  });
  if (plans.partial || plans.items.length > 1) throw new LifeOSApiError('AMBIGUOUS_PLAN');
  if (!plans.items.length) return { items: [], partial: false, noPlan: true };
  return list({ kind: 'Task', plan_id: plans.items[0].id });
}

/** Read-only, bounded, per-source queries. Failures are isolated to affected blocks. */
export async function queryDashboard(page, { list = readAll, now = new Date(), kinds } = {}) {
  if (page?.kind !== 'WorkspacePage' || page.archived_at)
    throw new LifeOSApiError('PAGE_UNAVAILABLE');
  const layout = page.data.layout;
  validateLayout(layout, kinds || KINDS);
  const sources = new Map();
  const read = (source) => {
    const key = JSON.stringify(Object.entries(source).sort(([a], [b]) => a.localeCompare(b)));
    if (!sources.has(key)) {
      sources.set(
        key,
        resolveSource(source, list, now).catch((error) => ({
          items: [],
          error: error.code || 'Could not load source',
        })),
      );
    }
    return sources.get(key);
  };
  const blocks = await Promise.all(
    layout.map(async (block) => ({
      block,
      result: block.type === 'text' ? { items: [] } : await read(block.source),
    })),
  );
  return { page, blocks };
}

/** Patch only previously observed members. Refresh remains authoritative for new membership. */
export function mergeDashboard(dashboard, records) {
  if (!dashboard) return dashboard;
  const incoming = new Map(records.filter(Boolean).map((record) => [record.id, record]));
  return {
    ...dashboard,
    blocks: dashboard.blocks.map(({ block, result }) => ({
      block,
      result: {
        ...result,
        items: result.items.flatMap((record) => {
          const next = incoming.get(record.id);
          if (!next || next.revision < record.revision) return [record];
          if (next.archived_at) return [];
          const source = block.source || {};
          if (
            ['area_id', 'project_id', 'collection_id'].some(
              (key) => source[key] && source[key] !== next[key],
            )
          )
            return [];
          if (source.query && !next.title.includes(source.query)) return [];
          return [next];
        }),
      },
    })),
  };
}
