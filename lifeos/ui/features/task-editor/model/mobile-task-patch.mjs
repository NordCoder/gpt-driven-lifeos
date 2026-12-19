// Property sheets reuse the shared task draft, but never send unrelated defaults.
export function mobileTaskPatch(record, field, values) {
  const initial = record.data || {};
  const data = {};
  const patch = {};
  const same = (left, right) => (left ?? null) === (right ?? null);
  const copy = (key) => {
    const fallback = { priority: 'normal', status: 'todo', scheduled_has_time: false }[key] ?? null;
    if (
      Object.hasOwn(values.data, key) &&
      !same(initial[key] ?? fallback, values.data[key] ?? fallback)
    )
      data[key] = values.data[key];
  };
  if (field === 'title' && values.title !== record.title) patch.title = values.title;
  if (field === 'title' && values.descriptionChanged) copy('description');
  const keys =
    {
      description: ['description'],
      date: ['due_date'],
      schedule: ['scheduled_at', 'scheduled_has_time'],
      duration: ['estimate_minutes'],
      priority: ['priority'],
      status: ['status'],
      labels: ['labels'],
      repeat: ['repeat'],
    }[field] || [];
  keys.forEach(copy);
  if (field === 'repeat' || (field === 'schedule' && values.temporalRepeat)) {
    if (field === 'schedule') copy('repeat');
    // Recurrence and its first planned occurrence are one property update.
    // The existing structured object is passed through unchanged unless edited.
    if (
      Object.hasOwn(values.data, 'recurrence') &&
      JSON.stringify(initial.recurrence ?? null) !== JSON.stringify(values.data.recurrence ?? null)
    )
      data.recurrence = values.data.recurrence;
    if (data.recurrence) {
      copy('scheduled_at');
      copy('scheduled_has_time');
    }
  }
  if (field === 'parent' && !same(initial.parent_id, values.data.parent_id)) {
    copy('parent_id');
    copy('position');
  }
  if (field === 'project') {
    for (const key of ['project_id', 'area_id']) {
      if (!same(record[key], values[key])) patch[key] = values[key] || null;
    }
    copy('subject_id');
  }
  if (field === 'section' || field === 'project') {
    copy('section_id');
    if (Object.keys(patch).length || Object.keys(data).length) copy('section');
  }
  if (Object.keys(data).length) patch.data = data;
  return patch;
}

export function mobileSubtaskDefaults(record, sections) {
  const data = record.data || {};
  return {
    area_id: record.area_id || null,
    project_id: record.project_id || null,
    preserveScope: true,
    data: {
      parent_id: record.id,
      ...(data.subject_id && { subject_id: data.subject_id }),
      ...(data.section_id && sections.some((row) => row.id === data.section_id && !row.archived_at)
        ? { section_id: data.section_id }
        : {}),
    },
  };
}
