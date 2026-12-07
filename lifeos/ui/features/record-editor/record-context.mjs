import { calendarBounds } from '../../config.mjs';
import { recordKindByView } from '../../shared/config/record-kinds.mjs';

export function resolveEditorContext({
  kind,
  defaults = {},
  active,
  selectedArea,
  selectedProject,
  selectedSubject,
  selectedCollection,
  now = new Date(),
}) {
  const inferred =
    kind ||
    (active === 'home'
      ? 'Capture'
      : active.startsWith('collection:')
        ? 'CollectionRecord'
        : /^(subject|project|area):/.test(active)
          ? 'Task'
          : recordKindByView[active] || 'Capture');

  const context = { ...defaults };
  const supportsArea = inferred === 'Task' || inferred === 'JournalEntry';
  if (supportsArea && active.startsWith('subject:') && selectedCollection?.area_id) {
    context.area_id = selectedCollection.area_id;
  }
  if (supportsArea && active.startsWith('area:') && selectedArea) {
    context.area_id = selectedArea.id;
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
    context.data = { scheduled_at: now.toISOString(), ...(context.data || {}) };
  }

  return { kind: inferred, defaults: context };
}
