import { moneyKinds } from '../../shared/config/record-labels.mjs';
import { isMonthly } from '../../../domain/finance.mjs';
import { listForRoute } from '../../../domain/task-lists.mjs';
import { localNoon } from '../../shared/lib/planning-dates.mjs';
import { calendarBounds } from '../../config.mjs';
import { recordKindByView } from '../../shared/config/record-kinds.mjs';
import { noteDefaults } from '../../../domain/journal.mjs';
import { parseNotesRoute } from '../notes/notes-routes.mjs';

export function resolveEditorContext({
  kind,
  defaults = {},
  active,
  selectedArea,
  selectedProject,
  selectedGoal,
  selectedSubject,
  selectedCollection,
  selectedNoteOwner,
  noteAreaId,
  now = new Date(),
}) {
  const noteSpace = parseNotesRoute(active);
  const inferred =
    kind ||
    (noteSpace ? 'JournalEntry' : null) ||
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
    ...moneyKinds,
    'Event',
  ].includes(inferred);
  const supportsProject = ['Task', 'JournalEntry', 'Event', ...moneyKinds].includes(inferred);
  const supportsSubject = ['Task', 'JournalEntry'].includes(inferred);
  // Context fills absent defaults; explicit null is an intentional choice.
  const inheritArea = (areaId) => {
    if (supportsArea && areaId && !Object.hasOwn(context, 'area_id')) context.area_id = areaId;
  };
  if (!defaults.preserveScope) {
    if (
      inferred === 'JournalEntry' &&
      noteSpace?.ownerId &&
      selectedNoteOwner?.id === noteSpace.ownerId
    ) {
      const owned = noteDefaults(noteSpace.type, noteSpace.ownerId);
      for (const key of ['area_id', 'project_id']) {
        if (Object.hasOwn(owned, key) && !Object.hasOwn(context, key)) context[key] = owned[key];
      }
      context.data = { ...owned.data, ...context.data };
      inheritArea(noteAreaId);
    }
    if (inferred === 'Task') inheritArea(listForRoute(active)?.id);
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
  if (moneyKinds.has(inferred)) {
    const dated = inferred !== 'FinancePlan' || isMonthly(context.data?.plan_type);
    context.data = { currency: 'RUB', ...(dated && { date: bounds.today }), ...context.data };
  }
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

// Scoped identity and Today defaults are always resolved in resolveEditorContext.
// Directory pages already expose one-tap creation beside their headings.
export function pageCreation({ active, areaMode, areaIssue, dashboard }, week) {
  if (active === 'week') {
    const day = week.offset ? week.dates[0].key : week.today;
    return [
      'Task',
      'Quick add task',
      { data: { scheduled_at: localNoon(day), scheduled_has_time: false } },
    ];
  }
  if (active === 'finance' || (active.startsWith('area:') && areaMode === 'finance'))
    return ['Expense', 'Quick add expense'];
  if (active.startsWith('area:') && areaMode === 'study')
    return areaIssue ? null : ['CollectionRecord', 'Quick add subject', { subjectCreation: true }];
  if (active.startsWith('goal:')) return ['Project', 'Quick add project'];
  if (active.startsWith('collection:')) return ['CollectionRecord', 'Quick add row'];
  if (
    (active === 'home' && !dashboard) ||
    ['tasks', 'inbox', 'today'].includes(active) ||
    /^(project|subject|area):/.test(active)
  )
    return ['Task', 'Quick add task'];
  return null;
}
