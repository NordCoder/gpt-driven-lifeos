export const searchKinds = [
  'Task',
  'Project',
  'Area',
  'Goal',
  'JournalEntry',
  'Collection',
  'CollectionRecord',
  'Event',
  'ContextDocument',
  'ExternalReference',
  'WorkspacePage',
  'Routine',
  'Metric',
  'DailyPlan',
  'WeeklyPlan',
  'Review',
  'Decision',
  'Expense',
  'Income',
  'Capture',
  'IntegrationState',
  'IntegrationOperation',
  'AutomationRun',
];

const normalize = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .toLocaleLowerCase();

export function searchRecords(records, query) {
  const tokens = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  return Object.values(records)
    .flat()
    .filter((record) => {
      if (record.archived_at) return false;
      const text = normalize(
        [record.title, record.kind, ...Object.values(record.data || {}).flat()].join(' '),
      );
      return tokens.every((token) => text.includes(token));
    })
    .sort((a, b) => {
      const titleMatch = (record) => {
        const title = normalize(record.title);
        return tokens.every((token) => title.includes(token)) ? 0 : 1;
      };
      return titleMatch(a) - titleMatch(b) || a.title.localeCompare(b.title);
    });
}
