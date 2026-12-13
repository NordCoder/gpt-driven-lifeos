import { legacyDatePatch } from '../../../../domain/legacy-recurrence.mjs';

// Compatibility adapter for callers/tests of historical civil-day arithmetic.
// Completion itself now runs the same calculation in the server transaction.
export function repeatDates(data, next) {
  const patch = legacyDatePatch(data, next, {
    now: new Date(),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  });
  if (!patch) throw new RangeError('Unavailable legacy repeat date');
  return patch;
}
