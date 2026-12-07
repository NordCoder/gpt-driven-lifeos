export function isTaskDone(record) {
  return ['done', 'completed'].includes(String(record?.data?.status || '').toLowerCase());
}

export function isOpenTask(record) {
  return (
    !record.archived_at &&
    !isTaskDone(record) &&
    String(record.data?.status || '').toLowerCase() !== 'cancelled'
  );
}
