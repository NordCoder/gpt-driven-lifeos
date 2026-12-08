export const recordKindByView = {
  week: 'Task',
  inbox: 'Task',
  today: 'Task',
  tasks: 'Task',
  projects: 'Project',
  goals: 'Goal',
  pages: 'WorkspacePage',
  journal: 'JournalEntry',
  finance: 'Expense',
  integrations: 'ExternalReference',
  automations: 'AutomationRun',
  routines: 'Routine',
  metrics: 'Metric',
  'daily-plans': 'DailyPlan',
  'weekly-plans': 'WeeklyPlan',
  reviews: 'Review',
  decisions: 'Decision',
};

export const readOnlyRecordKinds = new Set([
  'ContextDocument',
  'ExternalReference',
  'IntegrationState',
  'IntegrationOperation',
  'AutomationRun',
]);
