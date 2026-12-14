// Deliberate compatibility contract, shared by source and built-Worker
// acceptance. Update only when adding or removing a public system kind.
// Counts cannot distinguish a missing kind from an accidental new one.
export const EXPECTED_SYSTEM_KINDS = Object.freeze([
  'Area',
  'AutomationRun',
  'Capture',
  'Collection',
  'CollectionRecord',
  'ContextDocument',
  'DailyPlan',
  'Decision',
  'Event',
  'Expense',
  'ExternalReference',
  'FinancePlan',
  'Goal',
  'Income',
  'IntegrationOperation',
  'IntegrationState',
  'JournalEntry',
  'Metric',
  'NoteFolder',
  'Project',
  'Review',
  'Routine',
  'Section',
  'Task',
  'WeeklyPlan',
  'WorkspacePage',
]);

export const systemKindNames = (system) => Object.keys(system).sort();
