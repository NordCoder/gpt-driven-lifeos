import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';

const bodyOf = (record) => record.data?.body ?? '';

/**
 * One controller per open note, owned by the workspace rather than the
 * editor view. Editor adapters may mount/unmount without losing this queue.
 * Only the body is patched; metadata and ownership are not overwritten.
 */
export function createNoteSaveController(
  record,
  {
    request = api,
    key = mutationKey,
    onConfirmed = () => {},
    delay = 800,
    schedule = setTimeout,
    cancel = clearTimeout,
    recovered = null,
  } = {},
) {
  if (record?.kind !== 'JournalEntry' || record.archived_at)
    throw new TypeError('An active note is required');

  const id = record.id;
  const listeners = new Set();
  let confirmed = record;
  let latest = record;
  let pending = null;
  let timer = null;
  let inFlight = false;
  let disposed = false;
  let state = {
    body: bodyOf(record),
    revision: record.revision,
    phase: 'clean',
    error: null,
  };

  if (recovered) {
    pending = recovered.pending
      ? Object.freeze({ ...recovered.pending, data: Object.freeze({ ...recovered.pending.data }) })
      : null;
    state = {
      ...state,
      body: recovered.body,
      phase: pending ? 'unknown' : recovered.phase,
      error: pending ? 'NETWORK_UNKNOWN' : recovered.error,
    };
  }

  function publish(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  function stopTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }

  function arm() {
    stopTimer();
    if (disposed || state.phase !== 'dirty' || pending) return;
    timer = schedule(() => {
      timer = null;
      void save();
    }, delay);
  }

  function reconcile() {
    const changed = latest.revision > confirmed.revision;
    if (changed && (latest.archived_at || bodyOf(latest) !== bodyOf(confirmed))) {
      if (state.body === bodyOf(confirmed) && !latest.archived_at) {
        confirmed = latest;
        publish({
          body: bodyOf(confirmed),
          revision: confirmed.revision,
          phase: 'clean',
          error: null,
        });
      } else {
        publish({ phase: 'conflict', error: 'REVISION_CONFLICT' });
      }
      return;
    }
    // A metadata-only revision may be adopted, since our patch only contains
    // body. Never adopt a revision whose body changed under a local draft.
    if (changed) confirmed = latest;
    publish({
      revision: confirmed.revision,
      phase: state.body === bodyOf(confirmed) ? 'clean' : 'dirty',
      error: null,
    });
    arm();
  }

  function observe(next) {
    if (next?.id !== id || next.kind !== 'JournalEntry' || next.revision <= latest.revision) return;
    latest = next;
    if (pending) return; // A read cannot prove the outcome of an earlier write.
    stopTimer();
    reconcile();
  }

  function edit(body) {
    if (typeof body !== 'string' || body === state.body) return;
    if (pending || state.phase === 'conflict') {
      publish({ body });
      return;
    }
    publish({
      body,
      phase: body === bodyOf(confirmed) ? 'clean' : 'dirty',
      error: null,
    });
    arm();
  }

  async function save() {
    if (disposed || inFlight || state.phase === 'clean' || state.phase === 'conflict') return;
    stopTimer();
    if (!pending) {
      pending = Object.freeze({
        id,
        expected_revision: confirmed.revision,
        mutation_key: key(),
        data: Object.freeze({ body: state.body }),
      });
    }
    const args = pending;
    inFlight = true;
    publish({ phase: 'saving', error: null });
    let receipt;
    try {
      const result = await request('update', args);
      receipt = result.record;
      if (
        receipt?.id !== id ||
        receipt.kind !== 'JournalEntry' ||
        !Number.isInteger(receipt.revision) ||
        receipt.revision <= args.expected_revision ||
        bodyOf(receipt) !== args.data.body
      ) {
        throw Object.assign(new Error('Invalid note receipt'), { code: 'NETWORK_UNKNOWN' });
      }
    } catch (error) {
      const unknown = isUnknownOutcome(error);
      if (!unknown) pending = null;
      publish({
        phase: unknown ? 'unknown' : error?.code === 'REVISION_CONFLICT' ? 'conflict' : 'error',
        error: error?.code || 'SAVE_FAILED',
      });
      return;
    } finally {
      inFlight = false;
    }
    pending = null;
    confirmed = receipt;
    if (receipt.revision > latest.revision) latest = receipt;
    reconcile();
    onConfirmed(receipt);
  }

  function acceptRemote(next) {
    // Explicit discard/reload only. An unresolved mutation must be replayed
    // first, and a conflict requires a freshly obtained server record.
    if (
      pending ||
      inFlight ||
      next?.id !== id ||
      next.kind !== 'JournalEntry' ||
      next.revision < latest.revision ||
      (state.phase === 'conflict' && next.revision <= confirmed.revision)
    )
      return false;
    stopTimer();
    confirmed = latest = next;
    publish({
      body: bodyOf(next),
      revision: next.revision,
      phase: next.archived_at ? 'conflict' : 'clean',
      error: next.archived_at ? 'NOTE_ARCHIVED' : null,
    });
    onConfirmed(next);
    return true;
  }

  return {
    getSnapshot: () => state,
    checkpoint: () => ({
      confirmed: {
        id,
        kind: 'JournalEntry',
        revision: confirmed.revision,
        data: { body: bodyOf(confirmed) },
      },
      body: state.body,
      phase: state.phase,
      error: state.error,
      pending,
    }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit,
    observe,
    save,
    acceptRemote,
    // Used by a workspace owner on shutdown. Does not cancel a write or
    // discard the original request, which may have committed on the server.
    stopTimer,
    resume: arm,
    dispose() {
      disposed = true;
      stopTimer();
      listeners.clear();
    },
  };
}
