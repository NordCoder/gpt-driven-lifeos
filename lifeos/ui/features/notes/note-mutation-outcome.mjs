import { isUnknownOutcome } from '../../shared/api/client.mjs';

const beforeReceiptLookup = new Set([
  'AUTH_REQUIRED',
  'ACCESS_DENIED',
  'NOT_CONFIGURED',
  'AUDIT_UNAVAILABLE',
  'DATABASE_UNAVAILABLE',
  'IDEMPOTENCY_CONFLICT',
]);

// Even if the shared HTTP client settled its generic marker, the owner may
// have rejected an incomplete or inconsistent receipt. Its exact intent is
// the authoritative retry checkpoint.
export function unresolvedNoteMutation(error, replaying = false) {
  return (
    typeof error?.code !== 'string' ||
    isUnknownOutcome(error) ||
    (replaying && beforeReceiptLookup.has(error.code))
  );
}

export function noteMutationPending(state) {
  return state.phase === 'saving' || state.phase === 'unknown';
}
