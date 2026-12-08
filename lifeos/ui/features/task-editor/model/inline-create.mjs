import { mutationKey } from '../../../shared/api/client.mjs';

// Both task composer surfaces use this request builder for creation.
// Title interpretation is performed in the shared editor.
export function inlineCreateRequest(title, defaults = {}, key = mutationKey()) {
  const clean = title.trim();
  if (!clean) return null;
  return {
    kind: 'Task',
    title: clean,
    mutation_key: key,
    data: { status: 'todo', ...(defaults.data || {}) },
    ...(defaults.area_id ? { area_id: defaults.area_id } : {}),
    ...(defaults.project_id ? { project_id: defaults.project_id } : {}),
  };
}
