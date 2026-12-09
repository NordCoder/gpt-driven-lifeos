import { mutationKey } from '../../shared/api/client.mjs';

export function completionUndoRequest(operation, result, key = mutationKey()) {
  // Legacy recurring completion creates the successor in a separate request.
  // Structured recurrence uses one group receipt, including its successor,
  // so restore_tree can safely reverse that group.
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
