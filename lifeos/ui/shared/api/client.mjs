/** @typedef {import('./contracts.ts').ApiOperation} ApiOperation */

import { matchesRecordReceipt } from './record-receipt.mjs';
import { tabHeaders } from './tab-session.mjs';
import { taskLists, listAreaArgs } from '../../../domain/task-lists.mjs';
import { beginMutation, settleMutation } from './mutation-markers.mjs';

/** @type {Map<string, Promise<void>>} */
const listSetup = new Map();

// Opening a built-in list is read-only. Concurrent first writes share one
// idempotent Area creation. Failed setup is retried only on a user action.
/** @param {Pick<import('./contracts.ts').CreateArgs, 'kind'|'area_id'|'data'>} args */
function ensureListArea(args) {
  const id =
    args.kind === 'Section' && args.data?.scope_type === 'area' ? args.data.scope_id : args.area_id;
  const list = taskLists.find((item) => item.id === id);
  if (!list) return;
  if (!listSetup.has(list.id)) {
    const setup = api('create', listAreaArgs(list))
      .then(({ record }) => {
        if (record?.id !== list.id || record.kind !== 'Area')
          throw new LifeOSApiError('INVALID_RESPONSE');
      })
      .catch((error) => {
        listSetup.delete(list.id);
        throw error;
      });
    listSetup.set(list.id, setup);
  }
  return listSetup.get(list.id);
}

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
 * @param {{signal?: AbortSignal}} [options] Only list and record lookups are cancellable.
 * @returns {Promise<import('./contracts.ts').ApiResult<Op>>}
 */
export async function api(operation, args, options) {
  const signal =
    operation === 'list' || operation === 'get' || operation === 'note_stat'
      ? options?.signal
      : undefined;
  signal?.throwIfAborted();
  if (operation === 'create') {
    const input = /** @type {import('./contracts.ts').CreateArgs} */ (args);
    if (input?.kind === 'Section' || input?.kind === 'Task') {
      const setup = ensureListArea(input);
      if (setup) await setup;
    }
  }
  if ((operation === 'update' || operation === 'move_tree') && args && 'area_id' in args) {
    const setup = ensureListArea({ kind: 'Task', area_id: args.area_id, data: {} });
    if (setup) await setup;
  }
  const marker = beginMutation(operation, args);
  let payload;
  let response;
  try {
    response = await fetch(API_PREFIX + operation, {
      method: 'POST',
      ...(signal && { signal }),
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        ...tabHeaders(operation === 'folder_lock' && 'action' in args && args.action === 'unlock'),
        'Content-Type': 'application/json',
        'X-LifeOS-Client': '1',
      },
      body: JSON.stringify(args ?? {}),
    });
    payload = await response.json();
  } catch {
    signal?.throwIfAborted();
    if (response?.status === 401 || response?.status === 403) {
      if (marker?.prior) throw new LifeOSApiError('OUTCOME_UNKNOWN');
      if (marker) settleMutation(marker.key);
      throw new LifeOSApiError(response.status === 401 ? 'AUTH_REQUIRED' : 'ACCESS_DENIED');
    }
    throw new LifeOSApiError('NETWORK_UNKNOWN');
  }

  signal?.throwIfAborted();
  if (response.status === 401 || response.status === 403) {
    if (marker?.prior) throw new LifeOSApiError('OUTCOME_UNKNOWN');
    if (marker) settleMutation(marker.key);
    throw new LifeOSApiError(response.status === 401 ? 'AUTH_REQUIRED' : 'ACCESS_DENIED');
  }

  if (response.ok && payload?.status === 'ok') {
    if (
      (operation === 'get' || operation === 'note_stat') &&
      (!args ||
        !('id' in args) ||
        (operation === 'get' ? payload.record?.id : payload.id) !== args.id)
    ) {
      throw new LifeOSApiError('INVALID_RESPONSE');
    }
    if (!matchesRecordReceipt(operation, args ?? {}, payload))
      throw new LifeOSApiError('NETWORK_UNKNOWN');
    // A partial catalog can confirm an Area's presence, never absence.
    if (operation === 'list' && Array.isArray(payload.items) && payload.items[0]?.kind === 'Area') {
      for (const list of taskLists) {
        if (
          !listSetup.has(list.id) &&
          payload.items.some(
            (/** @type {import('./contracts.ts').LifeOSRecord} */ item) =>
              item.kind === 'Area' && item.id === list.id && !item.archived_at,
          )
        )
          listSetup.set(list.id, Promise.resolve());
      }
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
