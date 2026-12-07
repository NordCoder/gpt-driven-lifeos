import { mutationKey } from '../../../shared/api/client.mjs';

// The inline composer deliberately treats the title as literal text.
// The full editor remains the opt-in surface for natural-language intents.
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
