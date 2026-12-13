/** @typedef {import('./contracts.ts').ApiOperation} ApiOperation */

import { beginMutation, settleMutation } from './mutation-markers.mjs';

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
  const marker = beginMutation(operation, args);
  let payload;
  let response;
  try {
    response = await fetch(API_PREFIX + operation, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-LifeOS-Client': '1' },
      body: JSON.stringify(args ?? {}),
    });
    payload = await response.json();
  } catch {
    if (response?.status === 401 || response?.status === 403) {
      if (marker?.prior) throw new LifeOSApiError('OUTCOME_UNKNOWN');
      if (marker) settleMutation(marker.key);
      throw new LifeOSApiError(response.status === 401 ? 'AUTH_REQUIRED' : 'ACCESS_DENIED');
    }
    throw new LifeOSApiError('NETWORK_UNKNOWN');
  }

  if (response.status === 401 || response.status === 403) {
    if (marker?.prior) throw new LifeOSApiError('OUTCOME_UNKNOWN');
    if (marker) settleMutation(marker.key);
    throw new LifeOSApiError(response.status === 401 ? 'AUTH_REQUIRED' : 'ACCESS_DENIED');
  }

  if (response.ok && payload?.status === 'ok') {
    if (['create', 'update', 'archive', 'restore'].includes(operation)) {
      if (typeof payload.record?.id !== 'string') throw new LifeOSApiError('NETWORK_UNKNOWN');
    } else if (
      ['complete_tree', 'restore_tree', 'move_tree', 'move_note_folder'].includes(operation)
    ) {
      if (!Array.isArray(payload.records) || !payload.records.length)
        throw new LifeOSApiError('NETWORK_UNKNOWN');
    }
    if (marker) settleMutation(marker.key);
    return payload;
  }

  if (payload?.status === 'error' && typeof payload.error?.code === 'string') {
    const code = payload.error.code;
    // A rejection before receipt lookup cannot resolve an earlier lost response.
    if (
      marker?.prior &&
      [
        'AUTH_REQUIRED',
        'ACCESS_DENIED',
        'NOT_CONFIGURED',
        'AUDIT_UNAVAILABLE',
        'DATABASE_UNAVAILABLE',
        'IDEMPOTENCY_CONFLICT',
      ].includes(code)
    )
      throw new LifeOSApiError('OUTCOME_UNKNOWN', { requestId: payload.request_id });
    if (marker && code !== 'OUTCOME_UNKNOWN' && code !== 'NETWORK_UNKNOWN')
      settleMutation(marker.key);
    throw new LifeOSApiError(code, {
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
