// Restore user-owned records only. Provider/automation records retain their
// existing read-only workflows and are not exposed as arbitrary CRUD.
export const archiveKinds = [
  'Task',
  'Section',
  'Area',
  'Goal',
  'Project',
  'Collection',
  'CollectionRecord',
  'WorkspacePage',
  'JournalEntry',
  'NoteFolder',
  'Event',
  'Income',
  'FinancePlan',
  'Expense',
  'Metric',
  'Routine',
  'DailyPlan',
  'WeeklyPlan',
  'Review',
  'Decision',
  'Capture',
];

export async function queryArchive(list) {
  const results = await Promise.allSettled(
    archiveKinds.map((kind) => Promise.resolve().then(() => list({ kind, archived_only: true }))),
  );
  if (results.every((result) => result.status === 'rejected')) throw results[0].reason;
  const records = {};
  const partial = {};
  const archiveErrors = {};
  results.forEach((result, index) => {
    const kind = archiveKinds[index];
    if (result.status === 'fulfilled') {
      records[kind] = result.value.items;
      partial[kind] = result.value.partial;
    } else {
      archiveErrors[kind] = result.reason?.code || 'Could not load records';
    }
  });
  return { records, partial, archiveErrors };
}
