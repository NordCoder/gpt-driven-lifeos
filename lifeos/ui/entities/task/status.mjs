export function isTaskDone(record) {
  return ['done', 'completed'].includes(String(record?.data?.status || '').toLowerCase());
}
