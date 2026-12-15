import { api, LifeOSApiError } from './client.mjs';

export const PAGE_SIZE = 50;
export const VIEW_RECORD_LIMIT = 250;

/**
 * Preserve the existing UI cap and expose truncation explicitly.
 * The caller may inject a list request for deterministic tests.
 * @param {import('./contracts.ts').ListSource} source
 * @param {{ cursor?: string | null, list?: (args: import('./contracts.ts').ApiArgs<'list'>) =>
 *   Promise<import('./contracts.ts').Page<import('./contracts.ts').LifeOSRecord>> }} [options]
 * @returns {Promise<import('./contracts.ts').BoundedList<import('./contracts.ts').LifeOSRecord>>}
 */
export async function readAll(
  source,
  { cursor: start = null, list = (args) => api('list', args) } = {},
) {
  /** @type {import('./contracts.ts').LifeOSRecord[]} */
  const items = [];
  /** @type {string | null} */
  let cursor = start;
  let locks;
  const seen = new Set(start ? [start] : []);

  do {
    /** @type {import('./contracts.ts').Page<import('./contracts.ts').LifeOSRecord>} */
    const result = await list({
      ...source,
      full: true,
      limit: Math.min(PAGE_SIZE, VIEW_RECORD_LIMIT - items.length),
      cursor,
    });
    if (
      !Array.isArray(result.items) ||
      (result.next_cursor !== null && typeof result.next_cursor !== 'string')
    ) {
      throw new LifeOSApiError('INVALID_RESPONSE');
    }
    if (!cursor) locks = result.folder_locks;
    items.push(...result.items);
    cursor = result.next_cursor;
    if (cursor && seen.has(cursor)) {
      throw new LifeOSApiError('INVALID_RESPONSE');
    }
    if (cursor) seen.add(cursor);
  } while (cursor && items.length < VIEW_RECORD_LIMIT);

  return {
    items,
    partial: Boolean(cursor),
    ...(cursor && { next_cursor: cursor }),
    ...(locks && { folder_locks: locks }),
  };
}
