import { localNoon } from '../../shared/lib/planning-dates.mjs';
import { calendarBounds } from '../../config.mjs';
import { recordKindByView } from '../../shared/config/record-kinds.mjs';

export function resolveEditorContext({
  kind,
  defaults = {},
  active,
  selectedArea,
  selectedProject,
  selectedGoal,
  selectedSubject,
  selectedCollection,
  now = new Date(),
}) {
  const inferred =
    kind ||
    (active === 'home'
      ? 'Task'
      : active.startsWith('collection:')
        ? 'CollectionRecord'
        : /^(subject|project|area):/.test(active)
          ? 'Task'
          : recordKindByView[active] || 'Task');

  const context = { ...defaults };
  const supportsArea = ['Task', 'JournalEntry', 'Goal', 'Project', 'WorkspacePage'].includes(
    inferred,
  );
  if (supportsArea && active.startsWith('subject:') && selectedCollection?.area_id) {
    context.area_id = selectedCollection.area_id;
  }
  if (!defaults.preserveScope && supportsArea && active.startsWith('area:') && selectedArea) {
    context.area_id = selectedArea.id;
  }
  if (inferred === 'Project' && active.startsWith('goal:') && selectedGoal) {
    context.data = { ...(context.data || {}), goal_id: selectedGoal.id };
    if (selectedGoal.area_id) context.area_id = selectedGoal.area_id;
  }
  if (inferred === 'Task' && active.startsWith('project:') && selectedProject) {
    context.project_id = selectedProject.id;
  }
  if (inferred === 'JournalEntry' && !defaults.data?.date) {
    context.data = { ...(context.data || {}), date: calendarBounds(now).today };
  }
  if (supportsArea && active.startsWith('subject:') && selectedSubject) {
    context.data = { ...(context.data || {}), subject_id: selectedSubject.id };
  }
  if (active === 'today' && inferred === 'Task') {
    context.data = {
      scheduled_at: localNoon(calendarBounds(now).today),
      scheduled_has_time: false,
      ...(context.data || {}),
    };
  }

  return { kind: inferred, defaults: context };
}
