import { api, mutationKey } from '../../shared/api/client.mjs';

export function getSectionScope(active) {
  for (const [prefix, scope_type] of [
    ['project:', 'project'],
    ['area:', 'area'],
    ['subject:', 'subject'],
  ]) {
    if (active.startsWith(prefix)) return { scope_type, scope_id: active.slice(prefix.length) };
  }
  return { scope_type: 'global' };
}

export async function changeTaskSection(action, options) {
  if (action === 'create') {
    await api('create', {
      kind: 'Section',
      title: options.title,
      mutation_key: options.mutation_key || mutationKey(),
      data: { ...options.scope, position: options.position },
    });
  } else if (action === 'rename') {
    await api('update', {
      id: options.record.id,
      expected_revision: options.record.revision,
      mutation_key: options.mutation_key || mutationKey(),
      title: options.title,
    });
  } else if (action === 'archive' || action === 'restore') {
    await api(action, {
      id: options.record.id,
      expected_revision: options.record.revision,
      mutation_key: options.mutation_key || mutationKey(),
    });
  } else {
    throw Error('Unsupported section operation');
  }
  return true;
}
