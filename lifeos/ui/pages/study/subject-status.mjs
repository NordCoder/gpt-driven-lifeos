export const statusTone = (value) => {
  const status = String(value || '').toLocaleLowerCase();
  if (/(done|complete|closed|закрыт|сдан|готов)/u.test(status)) return 'complete';
  if (/(doing|progress|процесс|в работе)/u.test(status)) return 'progress';
  if (/(block|overdue|просроч|заблок)/u.test(status)) return 'blocked';
  if (/(wait|ожида)/u.test(status)) return 'waiting';
  return 'default';
};
