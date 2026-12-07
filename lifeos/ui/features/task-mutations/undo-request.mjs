import { mutationKey } from '../../shared/api/client.mjs';

export function completionUndoRequest(operation, result, key = mutationKey()) {
  // Recurring completion also creates a new occurrence. Restoring only the
  // completed tree would leave that extra occurrence behind.
  if (operation.operation !== 'complete_tree' || operation.repeatArgs) return null;
  const records = result.records || [];
  const root = records.find((record) => record.id === operation.record.id);
  if (!root || root.data?.status !== 'done' || root.revision <= operation.record.revision) {
    return null;
  }
  return {
    title: root.title,
    ids: records.map((record) => record.id),
    args: { id: root.id, expected_revision: root.revision, mutation_key: key },
  };
}
