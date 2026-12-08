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

export async function changeTaskSection(action, options, { sectionPartial, taskPartial }) {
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
  } else if (action === 'convert') {
    if (sectionPartial || taskPartial) throw Error('Load all tasks and sections before converting');
    const matches = options.sections.filter((section) => section.title === options.title);
    if (matches.length > 1) throw Error('Multiple sections share this name');
    let section = matches[0];
    if (!section) {
      const result = await api('create', {
        kind: 'Section',
        title: options.title,
        mutation_key: 'legacy_section_' + options.tasks[0].id,
        data: {
          ...options.scope,
          position: options.sections.length
            ? Math.max(...options.sections.map((item) => item.data.position || 0)) + 1
            : 0,
        },
      });
      section = result.record;
    }
    for (const task of options.tasks) {
      if (task.data.section === options.title && !task.data.section_id) {
        await api('update', {
          id: task.id,
          expected_revision: task.revision,
          mutation_key: 'legacy_task_' + task.id + '_' + task.revision,
          data: { section_id: section.id, section: null },
        });
      }
    }
  } else if (action === 'move') {
    const index = options.sections.findIndex((section) => section.id === options.record.id);
    const other = options.sections[index + options.direction];
    if (!other) return false;
    const position = options.record.data.position || 0;
    const otherPosition = other.data.position || 0;
    await api('update', {
      id: options.record.id,
      expected_revision: options.record.revision,
      mutation_key: mutationKey(),
      data: {
        position:
          otherPosition === position ? Math.max(0, position + options.direction) : otherPosition,
      },
    });
    if (otherPosition !== position) {
      await api('update', {
        id: other.id,
        expected_revision: other.revision,
        mutation_key: mutationKey(),
        data: { position },
      });
    }
  }
  return true;
}
