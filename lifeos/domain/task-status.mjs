// Imported tasks can use either completion spelling. Cancellation hides a task
// from active views but must never trigger completion or create a successor.
export function isDoneStatus(status) {
  const value = String(status ?? '').toLowerCase();
  return value === 'done' || value === 'completed';
}

export function isTaskDone(record) {
  return isDoneStatus(record?.data?.status);
}

export function isTaskCancelled(record) {
  return String(record?.data?.status ?? '').toLowerCase() === 'cancelled';
}

export function isOpenTask(record) {
  return Boolean(record) && !record.archived_at && !isTaskDone(record) && !isTaskCancelled(record);
}
