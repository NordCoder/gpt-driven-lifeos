/** @typedef {import('./contracts.ts').ApiOperation} ApiOperation */

const API_PREFIX = '/api/lifeos/v1/';

export class LifeOSApiError extends Error {
  /**
   * @param {string} code
   * @param {{ field?: string, requestId?: string }} [details]
   */
  constructor(code, details = {}) {
    super(code === 'NETWORK_UNKNOWN' ? 'Network unavailable' : code);
    this.name = 'LifeOSApiError';
    this.code = code;
    this.field = details.field;
    this.requestId = details.requestId;
  }
}

/**
 * Unknown transport results must never be treated as definite write failures.
 * No implicit retries: the mutation owner retains the original request/key.
 * @template {ApiOperation} Op
 * @param {Op} operation
 * @param {import('./contracts.ts').ApiArgs<Op>} args
 * @returns {Promise<import('./contracts.ts').ApiResult<Op>>}
 */
export async function api(operation, args) {
  let payload;
  try {
    const response = await fetch(API_PREFIX + operation, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-LifeOS-Client': '1' },
      body: JSON.stringify(args ?? {}),
    });
    payload = await response.json();
  } catch {
    throw new LifeOSApiError('NETWORK_UNKNOWN');
  }

  if (payload?.status === 'ok') {
    return payload;
  }

  if (payload?.status === 'error' && typeof payload.error?.code === 'string') {
    throw new LifeOSApiError(payload.error.code, {
      field: payload.error.field,
      requestId: payload.request_id,
    });
  }

  // An invalid response does not establish that the operation was rolled back.
  throw new LifeOSApiError('NETWORK_UNKNOWN');
}

/** @param {unknown} error */
export function isUnknownOutcome(error) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'NETWORK_UNKNOWN' || error.code === 'OUTCOME_UNKNOWN')
  );
}

export function mutationKey() {
  return 'ui_' + crypto.randomUUID().replaceAll('-', '');
}
