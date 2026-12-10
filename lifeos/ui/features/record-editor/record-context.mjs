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
  const supportsArea = [
    'Task',
    'JournalEntry',
    'Goal',
    'Project',
    'WorkspacePage',
    'Collection',
    'Expense',
    'Income',
    'Event',
  ].includes(inferred);
  const supportsProject = ['Task', 'JournalEntry', 'Event', 'Expense', 'Income'].includes(inferred);
  const supportsSubject = ['Task', 'JournalEntry'].includes(inferred);
  // Context fills absent defaults; explicit null is an intentional choice.
  const inheritArea = (areaId) => {
    if (supportsArea && areaId && !Object.hasOwn(context, 'area_id')) context.area_id = areaId;
  };
  if (!defaults.preserveScope) {
    if (selectedArea && active === 'area:' + selectedArea.id) inheritArea(selectedArea.id);
    if (selectedSubject && active === 'subject:' + selectedSubject.id) {
      if (supportsSubject && !Object.hasOwn(context.data || {}, 'subject_id'))
        context.data = { ...(context.data || {}), subject_id: selectedSubject.id };
      if (!supportsSubject || context.data?.subject_id === selectedSubject.id)
        inheritArea(selectedCollection?.area_id);
    }
    if (inferred === 'Project' && selectedGoal && active === 'goal:' + selectedGoal.id) {
      if (!Object.hasOwn(context.data || {}, 'goal_id')) {
        context.data = { ...(context.data || {}), goal_id: selectedGoal.id };
      }
      if (context.data.goal_id === selectedGoal.id) inheritArea(selectedGoal.area_id);
    }
    if (
      inferred === 'Project' &&
      selectedProject &&
      active === 'project:' + selectedProject.id &&
      context.project_id === selectedProject.id
    ) {
      inheritArea(selectedProject.area_id);
      if (!Object.hasOwn(context.data || {}, 'goal_id') && selectedProject.data?.goal_id)
        context.data = { ...(context.data || {}), goal_id: selectedProject.data.goal_id };
    }
    if (supportsProject && selectedProject && active === 'project:' + selectedProject.id) {
      if (!Object.hasOwn(context, 'project_id')) context.project_id = selectedProject.id;
      if (context.project_id === selectedProject.id) inheritArea(selectedProject.area_id);
    }
  }
  if (
    inferred === 'CollectionRecord' &&
    selectedCollection &&
    active === 'collection:' + selectedCollection.id &&
    !Object.hasOwn(context, 'collection_id')
  )
    context.collection_id = selectedCollection.id;
  const bounds = calendarBounds(now);
  if (
    ['JournalEntry', 'Metric', 'Decision', 'DailyPlan'].includes(inferred) &&
    !defaults.data?.date
  ) {
    context.data = { ...(context.data || {}), date: bounds.today };
  }
  if (inferred === 'WeeklyPlan' && !defaults.data?.week_start) {
    context.data = { ...(context.data || {}), week_start: bounds.weekStart };
  }
  if (inferred === 'Review') {
    context.data = {
      period_start: bounds.today,
      period_end: bounds.today,
      ...(context.data || {}),
    };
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
