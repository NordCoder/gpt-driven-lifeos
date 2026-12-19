import { readWorkspaceBlocks, resolveWorkspaceSource } from '../../../domain/workspace/sources.mjs';
import { KINDS } from '../../../schema.mjs';
import { calendarBounds, validateLayout } from '../../config.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { api, LifeOSApiError } from '../../shared/api/client.mjs';

export function chooseHomePage(pages, partial) {
  const candidates = pages.filter((page) => !page.archived_at && page.data?.show_on_home === true);
  return {
    page: !partial && candidates.length === 1 ? candidates[0] : null,
    conflict: candidates.length > 1,
    partial,
  };
}

export function resolveSource(source, list, now) {
  return resolveWorkspaceSource(source, list, calendarBounds(now));
}

/** Read-only, bounded, per-source queries. Failures are isolated to affected blocks. */
export async function queryDashboard(
  page,
  { list = readAll, now = new Date(), kinds, request = list === readAll ? api : null } = {},
) {
  if (page?.kind !== 'WorkspacePage' || page.archived_at)
    throw new LifeOSApiError('PAGE_UNAVAILABLE');
  const layout = page.data.layout;
  validateLayout(layout, kinds || KINDS);
  const references = new Map();
  const checkSource = async (source) => {
    if (!request) return;
    await Promise.all(
      [
        ['area_id', 'Area'],
        ['project_id', 'Project'],
        ['collection_id', 'Collection'],
      ]
        .filter(([key]) => source[key])
        .map(async ([key, kind]) => {
          const id = source[key];
          if (!references.has(id))
            references.set(
              id,
              Promise.resolve().then(() => request('get', { id })),
            );
          const { record } = await references.get(id);
          if (!record || record.id !== id || record.kind !== kind || record.archived_at)
            throw new LifeOSApiError('SOURCE_UNAVAILABLE');
        }),
    );
  };
  const blocks = await readWorkspaceBlocks(layout, async (source) => {
    await checkSource(source);
    return resolveSource(source, list, now);
  });
  return { page, blocks };
}

/** Patch only previously observed members. Refresh remains authoritative for new membership. */
export function mergeDashboard(dashboard, records) {
  if (!dashboard) return dashboard;
  const incoming = new Map(records.filter(Boolean).map((record) => [record.id, record]));
  const page = incoming.get(dashboard.page.id);
  return {
    ...dashboard,
    page:
      page?.kind === 'WorkspacePage' && page.revision >= dashboard.page.revision
        ? page
        : dashboard.page,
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
