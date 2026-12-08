export function isTaskDone(record) {
  return ['done', 'completed'].includes(String(record?.data?.status || '').toLowerCase());
}

export function isTaskCancelled(record) {
  return String(record?.data?.status || '').toLowerCase() === 'cancelled';
}

export function isOpenTask(record) {
  return !record.archived_at && !isTaskDone(record) && !isTaskCancelled(record);
}
