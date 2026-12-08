export const CATALOG_KINDS = Object.freeze([
  'Area',
  'Goal',
  'Project',
  'WorkspacePage',
  'Collection',
]);
export const CATALOG_MAX_AGE = 30_000;

/**
 * Cache confirmed catalog snapshots only. Route changes may share a pending read;
 * an explicit refresh starts a new generation (including after a write).
 */
export function createCatalogLoader({
  read,
  onSuccess,
  onError,
  now = Date.now,
  maxAge = CATALOG_MAX_AGE,
}) {
  let generation = 0;
  let pending = null;
  let syncedAt = null;
  const confirmed = new Map();

  function invalidate() {
    generation++;
    pending = null;
    syncedAt = null;
  }

  function refresh() {
    const current = ++generation;
    syncedAt = null;
    pending = Promise.resolve()
      .then(() =>
        Promise.allSettled(CATALOG_KINDS.map(async (kind) => read({ kind }))),
      )
      .then((results) => {
        if (generation !== current) return;
        const failed = [];
        results.forEach((result, index) => {
          const kind = CATALOG_KINDS[index];
          if (result.status === 'fulfilled') confirmed.set(kind, result.value);
          else failed.push(kind);
        });
        if (failed.length === CATALOG_KINDS.length) {
          onError();
          return;
        }
        // Keep previously confirmed rows for failed sources; publish healthy
        // sources even on a cold load. A degraded snapshot is retryable.
        if (!failed.length) syncedAt = now();
        onSuccess({
          records: Object.fromEntries(
            CATALOG_KINDS.map((kind) => [kind, confirmed.get(kind)?.items || []]),
          ),
          partial: [...confirmed.values()].some((result) => result.partial),
          failed,
        });
      })
      .catch(() => {
        if (generation === current) onError();
      })
      .finally(() => {
        if (generation === current) pending = null;
      });
    return pending;
  }

  function ensure() {
    if (pending) return pending;
    if (syncedAt !== null && now() >= syncedAt && now() - syncedAt < maxAge) {
      return Promise.resolve();
    }
    return refresh();
  }

  return { ensure, refresh, invalidate };
}
