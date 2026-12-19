import { readAll } from '../../shared/api/pagination.mjs';

export const searchKinds = [
  'Task',
  'Project',
  'Area',
  'Goal',
  'JournalEntry',
  'CollectionRecord',
  'Event',
  'ContextDocument',
  'ExternalReference',
  'Routine',
  'Metric',
  'DailyPlan',
  'WeeklyPlan',
  'Review',
  'Decision',
  'Expense',
  'Income',
  'FinancePlan',
  'Capture',
  'IntegrationState',
  'IntegrationOperation',
  'AutomationRun',
];

// Keep interactive requests responsive and stop taking work when search closes.
export async function loadSearchIndex(list = readAll, isCurrent = () => true) {
  let next = 0;
  const results = new Map();
  async function worker() {
    while (next < searchKinds.length && isCurrent()) {
      const kind = searchKinds[next++];
      try {
        results.set(kind, await list({ kind }));
      } catch (error) {
        if (error?.code === 'AUTH_REQUIRED' || error?.code === 'ACCESS_DENIED') {
          next = searchKinds.length;
          throw error;
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  const records = {};
  const partial = [];
  const failed = [];
  for (const kind of searchKinds) {
    const source = results.get(kind);
    if (!source) failed.push(kind);
    else {
      records[kind] = source.items;
      if (
        source.partial ||
        (kind === 'JournalEntry' && source.items.some((row) => row.body_omitted))
      )
        partial.push(kind);
    }
  }
  return { records, partial, failed };
}

export const normalizeSearch = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .toLocaleLowerCase();

const containsAll = (text, tokens) => tokens.every((token) => text.includes(token));

function searchTerms(query) {
  const phrase = normalizeSearch(query).trim().replace(/\s+/g, ' ');
  return { phrase, tokens: phrase.split(' ') };
}

export function searchRank(record, query) {
  return rank(record, searchTerms(query));
}

function rank(record, { phrase, tokens }) {
  if (!phrase || record.archived_at) return null;
  const title = normalizeSearch(record.title).trim().replace(/\s+/g, ' ');
  const data = record.data || {};
  if (title === phrase) return 0;
  if (title.startsWith(phrase)) return 1;
  if (containsAll(title, tokens)) return 2;
  const description = normalizeSearch(
    [data.description, data.body, data.notes, data.summary].filter(Boolean).join(' '),
  );
  if (containsAll(title + ' ' + description, tokens)) return 3;
  const metadata = normalizeSearch([record.kind, ...Object.values(data).flat()].join(' '));
  if (containsAll(title + ' ' + metadata, tokens)) return 4;
  return null;
}

export function searchRecords(records, query) {
  const terms = searchTerms(query);
  if (!terms.phrase) return [];
  const unique = new Map(
    Object.values(records)
      .flat()
      .filter((record) => record?.id)
      .map((record) => [record.id, record]),
  );
  return [...unique.values()]
    .map((record) => ({ record, rank: rank(record, terms) }))
    .filter(({ rank }) => rank !== null)
    .sort((a, b) => a.rank - b.rank || a.record.title.localeCompare(b.record.title))
    .map(({ record }) => record);
}
