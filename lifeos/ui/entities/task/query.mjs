export const normalizeQuery = (query) =>
  String(query || '')
    .trim()
    .toLocaleLowerCase();

export function matchesRecord(record, query) {
  const normalized = normalizeQuery(query);
  return (
    !normalized ||
    [record.title, ...Object.values(record.data || {})].some((value) =>
      String(value ?? '')
        .toLocaleLowerCase()
        .includes(normalized),
    )
  );
}
