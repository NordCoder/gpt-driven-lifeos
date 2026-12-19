export async function resolveWorkspaceSource(source, list, bounds) {
  if (!source.plan_scope) return list(source);
  const daily = source.plan_scope === 'daily';
  const plans = await list({
    kind: daily ? 'DailyPlan' : 'WeeklyPlan',
    plan_date: daily ? bounds.today : bounds.weekStart,
  });
  if (plans.partial || plans.items.length > 1) {
    const code = 'AMBIGUOUS_PLAN';
    throw Object.assign(new Error(code), { code });
  }
  if (!plans.items.length) return { items: [], partial: false, noPlan: true };
  return list({ kind: 'Task', plan_id: plans.items[0].id });
}

// Share a pending read across identical sources for this layout only.
export function readWorkspaceBlocks(layout, readSource) {
  const sources = new Map();
  const read = (source) => {
    const key = JSON.stringify(Object.entries(source).sort(([a], [b]) => a.localeCompare(b)));
    if (!sources.has(key)) {
      sources.set(
        key,
        Promise.resolve()
          .then(() => readSource(source))
          .catch((error) => ({
            items: [],
            error: error?.code || 'Could not load source',
          })),
      );
    }
    return sources.get(key);
  };
  return Promise.all(
    layout.map(async (block) => ({
      block,
      result: block.type === 'text' ? { items: [] } : await read(block.source),
    })),
  );
}
