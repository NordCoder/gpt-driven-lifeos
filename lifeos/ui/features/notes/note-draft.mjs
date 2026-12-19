import { NOTE_INLINE_BYTES } from '../../../domain/note-limits.mjs';
import { api, mutationKey } from '../../shared/api/client.mjs';
import { unresolvedNoteMutation } from './note-mutation-outcome.mjs';

const bodyOf = (record) => record.data?.body ?? '';
const titleOf = (record) => record.title ?? '';
const validTitle = (title) => title.trim().length > 0 && title.length <= 300;

/**
 * One controller per open note, owned by the workspace rather than the
 * editor view. Editor adapters may mount/unmount without losing this queue.
 * Title and body share one revision queue. Only changed fields are patched;
 * ownership and other metadata are never overwritten.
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
  if (record?.kind !== 'JournalEntry' || record.archived_at || record.body_omitted)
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
    title: titleOf(record),
    revision: record.revision,
    phase: 'clean',
    error: null,
  };

  if (recovered) {
    pending = recovered.pending
      ? Object.freeze({
          ...recovered.pending,
          ...(recovered.pending.data && { data: Object.freeze({ ...recovered.pending.data }) }),
        })
      : null;
    state = {
      ...state,
      body: recovered.body,
      title: recovered.title ?? titleOf(record),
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

  const titleDirty = () => state.title.trim() !== titleOf(confirmed);
  const bodyDirty = () => state.body !== bodyOf(confirmed);

  function reconcile() {
    const changed = latest.revision > confirmed.revision;
    if (changed) {
      const remoteBodyChanged = bodyOf(latest) !== bodyOf(confirmed);
      const remoteTitleChanged = titleOf(latest) !== titleOf(confirmed);
      if (
        latest.archived_at ||
        (remoteBodyChanged && bodyDirty()) ||
        (remoteTitleChanged && titleDirty())
      ) {
        publish({ phase: 'conflict', error: 'REVISION_CONFLICT' });
        return;
      }
      // Adopt disjoint remote edits without overwriting a local field.
      const body = bodyDirty() ? state.body : bodyOf(latest);
      const title = titleDirty() ? state.title : titleOf(latest);
      confirmed = latest;
      publish({
        body,
        title,
        revision: confirmed.revision,
        phase:
          body !== bodyOf(confirmed) || title.trim() !== titleOf(confirmed) ? 'dirty' : 'clean',
        error: null,
      });
    } else {
      publish({
        revision: confirmed.revision,
        phase: bodyDirty() || titleDirty() ? 'dirty' : 'clean',
        error: null,
      });
    }
    arm();
  }

  function observe(next) {
    if (
      next?.body_omitted ||
      next?.id !== id ||
      next.kind !== 'JournalEntry' ||
      next.revision <= latest.revision
    )
      return;
    latest = next;
    if (pending) return; // A read cannot prove the outcome of an earlier write.
    stopTimer();
    reconcile();
  }

  function change(patch) {
    if (pending || state.phase === 'conflict') {
      publish(patch);
      return;
    }
    const body = patch.body ?? state.body;
    const title = patch.title ?? state.title;
    publish({
      ...patch,
      phase: body !== bodyOf(confirmed) || title.trim() !== titleOf(confirmed) ? 'dirty' : 'clean',
      error: null,
    });
    arm();
  }

  function edit(body) {
    if (typeof body === 'string' && body !== state.body) change({ body });
  }

  function editTitle(title) {
    if (typeof title === 'string' && title.length <= 300 && title !== state.title)
      change({ title });
  }

  async function save() {
    if (disposed || inFlight || state.phase === 'clean' || state.phase === 'conflict') return;
    stopTimer();
    const replaying = Boolean(pending);
    if (!pending) {
      if (!titleDirty() && !bodyDirty()) {
        publish({ phase: 'clean', error: null });
        return;
      }
      if (titleDirty() && !validTitle(state.title)) {
        publish({ phase: 'error', error: 'INVALID_TITLE' });
        return;
      }
      pending = Object.freeze({
        id,
        expected_revision: confirmed.revision,
        mutation_key: key(),
        ...(titleDirty() && { title: state.title.trim() }),
        ...(bodyDirty() && { data: Object.freeze({ body: state.body }) }),
      });
    }
    const args = pending;
    inFlight = true;
    publish({ phase: 'saving', error: null });
    let receipt;
    try {
      const body = args.data?.body ?? bodyOf(confirmed);
      const encoded = new TextEncoder().encode(body);
      const replace =
        args.data &&
        (encoded.length > NOTE_INLINE_BYTES ||
          new TextEncoder().encode(bodyOf(confirmed)).length > NOTE_INLINE_BYTES);
      const result = await request(replace ? 'note_replace' : 'update', args);
      receipt = result?.record;
      if (receipt?.body_omitted && receipt.body_bytes === encoded.length) {
        const digest = await crypto.subtle.digest('SHA-256', encoded);
        const hash = Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
        if (hash === receipt.body_sha256) {
          receipt = { ...receipt, body_omitted: false, data: { ...receipt.data, body } };
        }
      }
      if (
        receipt?.id !== id ||
        receipt.kind !== 'JournalEntry' ||
        receipt.archived_at ||
        receipt.revision !== args.expected_revision + 1 ||
        typeof receipt.data?.body !== 'string' ||
        receipt.data.body !== (args.data?.body ?? bodyOf(confirmed)) ||
        titleOf(receipt) !== (args.title ?? titleOf(confirmed))
      ) {
        throw Object.assign(new Error('Invalid note receipt'), { code: 'NETWORK_UNKNOWN' });
      }
    } catch (error) {
      const unknown = unresolvedNoteMutation(error, replaying);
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
      title: titleOf(next),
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
        title: titleOf(confirmed),
        data: { body: bodyOf(confirmed) },
      },
      body: state.body,
      title: state.title,
      phase: state.phase,
      error: state.error,
      pending,
    }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit,
    editTitle,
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
