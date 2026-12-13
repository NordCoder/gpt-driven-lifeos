import { beginMutation, settleMutation } from '../../shared/api/mutation-markers.mjs';

const idle = Object.freeze({ phase: 'idle' });
const rejected = new Set([
  'INVALID_ARGUMENT',
  'LIMIT_EXCEEDED',
  'INVALID_REFERENCE',
  'REVISION_CONFLICT',
  'INVALID_STATE',
  'NOT_FOUND',
  'IDEMPOTENCY_CONFLICT',
  'NOT_CONFIGURED',
  'AUTH_REQUIRED',
  'ACCESS_DENIED',
]);
const beforeReceipt = new Set([
  'NOT_CONFIGURED',
  'AUTH_REQUIRED',
  'ACCESS_DENIED',
  'IDEMPOTENCY_CONFLICT',
  'INVALID_REFERENCE',
  'INVALID_STATE',
  'NOT_FOUND',
]);

async function hashFile(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function validReceipt(operation, receipt) {
  if (typeof receipt?.id !== 'string' || !/^los_[a-f0-9]{32}$/.test(receipt.id)) return false;
  return operation.action === 'remove'
    ? receipt.id === operation.args.file_id
    : Number.isSafeInteger(receipt.revision) && receipt.revision >= 2;
}

// One tab-wide operation owner per record. Panels are disposable views of this
// registry, not owners of requests. A pending File is never serialized.
export function createAttachmentMutations({
  request,
  hash = hashFile,
  begin = beginMutation,
  settle = settleMutation,
}) {
  const states = new Map();
  const listeners = new Set();
  const snapshot = (id) => states.get(id) || idle;
  function publish(id, state) {
    states.set(id, state);
    for (const listener of listeners) listener();
  }

  async function send(id, operation, replay = false) {
    publish(id, { phase: 'sending' });
    let marker;
    try {
      if (operation.action === 'upload' && !operation.args.sha256) {
        try {
          const sha256 = await hash(operation.file);
          operation = { ...operation, args: Object.freeze({ ...operation.args, sha256 }) };
        } catch {
          publish(id, { phase: 'rejected', error: 'FILE_READ_FAILED' });
          return;
        }
      }
      marker = begin('attachment_' + operation.action, operation.args);
      const receipt = await request(operation.action, operation.args, operation.file);
      if (!validReceipt(operation, receipt)) throw new Error('Invalid attachment receipt');
      if (marker) settle(marker.key);
      publish(id, { phase: 'confirmed', receipt });
    } catch (error) {
      const code = error?.code;
      if (rejected.has(code) && !(replay && beforeReceipt.has(code))) {
        if (marker) settle(marker.key);
        publish(id, { phase: 'rejected', error: code });
      } else {
        publish(id, { phase: 'unknown', operation });
      }
    }
  }

  return {
    snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(id, operation) {
      if (['sending', 'unknown'].includes(snapshot(id).phase)) return;
      if (operation.args.id !== id) throw new TypeError('Attachment owner mismatch');
      return send(id, { ...operation, args: Object.freeze({ ...operation.args }) });
    },
    retry(id) {
      const state = snapshot(id);
      if (state.phase === 'unknown') return send(id, state.operation, true);
    },
  };
}
