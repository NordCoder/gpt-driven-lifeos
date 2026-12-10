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

export const normalizeSearch = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .toLocaleLowerCase();

const containsAll = (text, tokens) => tokens.every((token) => text.includes(token));

export function searchRank(record, query) {
  const phrase = normalizeSearch(query).trim().replace(/\s+/g, ' ');
  if (!phrase || record.archived_at) return null;
  const tokens = phrase.split(' ');
  const title = normalizeSearch(record.title).trim().replace(/\s+/g, ' ');
  const data = record.data || {};
  const description = normalizeSearch(
    [data.description, data.body, data.notes, data.summary].filter(Boolean).join(' '),
  );
  const metadata = normalizeSearch([record.kind, ...Object.values(data).flat()].join(' '));
  if (title === phrase) return 0;
  if (title.startsWith(phrase)) return 1;
  if (containsAll(title, tokens)) return 2;
  if (containsAll(title + ' ' + description, tokens)) return 3;
  if (containsAll(title + ' ' + metadata, tokens)) return 4;
  return null;
}

export function searchRecords(records, query) {
  const unique = new Map(
    Object.values(records)
      .flat()
      .filter((record) => record?.id)
      .map((record) => [record.id, record]),
  );
  return [...unique.values()]
    .map((record) => ({ record, rank: searchRank(record, query) }))
    .filter(({ rank }) => rank !== null)
    .sort((a, b) => a.rank - b.rank || a.record.title.localeCompare(b.record.title))
    .map(({ record }) => record);
}
