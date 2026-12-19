import { mutationKey } from '../../shared/api/client.mjs';

export function completionUndoRequest(operation, result, key = mutationKey()) {
  // Both recurrence models now use one confirmed group receipt, including
  // any successor. Undo must use precisely the revisions in that receipt.
  if (operation.operation !== 'complete_tree') return null;
  const records = result.records || [];
  const root = records.find((record) => record.id === operation.record.id);
  if (!root || root.data?.status !== 'done' || root.revision <= operation.record.revision) {
    return null;
  }
  return {
    op: 'restore_tree',
    title: root.title,
    ids: records.map((record) => record.id),
    args: { id: root.id, expected_revision: root.revision, mutation_key: key },
  };
}
