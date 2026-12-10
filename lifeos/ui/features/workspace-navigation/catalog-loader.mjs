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
      .then(() => Promise.allSettled(CATALOG_KINDS.map(async (kind) => read({ kind }))))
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

  // A route GET is independent of the catalog TTL. A confirmed project
  // created or moved through MCP can invalidate an otherwise fresh snapshot.
  // Wait for a read already in flight before deciding whether it is stale.
  async function ensureProject(project) {
    const current = generation;
    if (pending) await pending;
    // A newer refresh (or unmount invalidation) owns the next snapshot.
    if (generation !== current || pending) return pending;
    const byId = new Map(
      (confirmed.get('Project')?.items || []).map((record) => [record.id, record]),
    );
    const cached = byId.get(project.id);
    if (!cached || cached.revision < project.revision || cached.project_id !== project.project_id) {
      return refresh();
    }
    const seen = new Set([cached.id]);
    let parentId = cached.project_id;
    while (parentId && !seen.has(parentId)) {
      const parent = byId.get(parentId);
      // A parent might have been archived or be outside the bounded catalog.
      // Reconcile once for this route snapshot, not on every catalog render.
      if (!parent) return refresh();
      seen.add(parentId);
      parentId = parent.project_id;
    }
    return ensure();
  }

  return { ensure, ensureProject, refresh, invalidate };
}
