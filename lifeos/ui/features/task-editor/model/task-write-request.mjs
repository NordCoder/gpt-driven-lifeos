import { isTaskDone } from '../../../entities/task/status.mjs';
import { mutationKey } from '../../../shared/api/client.mjs';
import { inlineCreateRequest } from './inline-create.mjs';
import { mobileTaskPatch } from './mobile-task-patch.mjs';

// Build once at submit time. Both editors keep the returned operation intact
// for explicit retries. A property sheet may close without writing anything.
export function taskWriteRequest({ record, defaults, field }, values, nextKey = mutationKey) {
  const { title, data, project_id, area_id, moveTree } = values;
  if (!title.trim()) return { error: 'Enter a task name' };
  if (isTaskDone(values) && !isTaskDone(record)) {
    return { error: 'Complete the task using its circle so subtasks are completed too.' };
  }

  if (!record) {
    return {
      op: 'create',
      args: inlineCreateRequest(title, { ...defaults, ...values }, nextKey()),
    };
  }

  const patch = field
    ? mobileTaskPatch(record, field, values)
    : { title, data, project_id, area_id };
  if (!Object.keys(patch).length) return null;
  return {
    op: moveTree ? 'move_tree' : 'update',
    args: {
      id: record.id,
      expected_revision: record.revision,
      mutation_key: nextKey(),
      ...patch,
    },
  };
}
