// A task without a project may still belong to an area or study subject.
export function taskScopeKind(task) {
  if (task.project_id) return 'project';
  if (task.area_id) return 'area';
  return task.data?.subject_id ? 'subject' : 'inbox';
}

export function matchesTaskProject(task, project) {
  if (project === 'no-project') return !task.project_id;
  if (project === 'inbox') return taskScopeKind(task) === 'inbox';
  return !project || task.project_id === project;
}

export const normalizeQuery = (query) =>
  String(query || '')
    .trim()
    .toLocaleLowerCase();

export function matchesRecord(record, query) {
  const normalized = normalizeQuery(query);
  return (
    !normalized ||
    [record.title, ...Object.values(record.data || {})].some((value) =>
      String(value ?? '')
        .toLocaleLowerCase()
        .includes(normalized),
    )
  );
}
