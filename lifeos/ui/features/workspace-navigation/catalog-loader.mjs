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

  function invalidate() {
    generation++;
    pending = null;
    syncedAt = null;
  }

  function refresh() {
    const current = ++generation;
    syncedAt = null;
    pending = Promise.resolve()
      .then(() => Promise.all(CATALOG_KINDS.map((kind) => read({ kind }))))
      .then((results) => {
        if (generation !== current) return;
        syncedAt = now();
        onSuccess({
          records: Object.fromEntries(
            CATALOG_KINDS.map((kind, index) => [kind, results[index].items]),
          ),
          partial: results.some((result) => result.partial),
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
