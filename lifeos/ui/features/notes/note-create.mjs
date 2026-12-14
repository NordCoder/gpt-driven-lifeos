import { api, LifeOSApiError, mutationKey } from '../../shared/api/client.mjs';
import { unresolvedNoteMutation } from './note-mutation-outcome.mjs';
import { noteDraftStorage } from './note-draft-storage.mjs';
import { noteScopeOf } from '../../../domain/journal.mjs';
import { parseNotesRoute } from './notes-routes.mjs';

const STORAGE = 'lifeos.note-create.v1';
const empty = () => ({ phase: 'idle', scope: null, args: null, record: null, error: null });

function scopeMatches(scope, record) {
  const expected = parseNotesRoute(scope);
  const actual = noteScopeOf(record);
  return Boolean(expected && actual?.type === expected.type && actual.ownerId === expected.ownerId);
}

function restore(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE) || 'null');
    const args = saved?.args;
    if (
      !args ||
      args.kind !== 'JournalEntry' ||
      typeof args.title !== 'string' ||
      !args.title.trim() ||
      args.title.length > 300 ||
      typeof args.mutation_key !== 'string' ||
      !/^ui_[a-f0-9]{32}$/.test(args.mutation_key) ||
      args.data?.body !== '' ||
      !scopeMatches(saved.scope, args)
    )
      return empty();
    return { ...empty(), phase: 'unknown', scope: saved.scope, args, error: 'NETWORK_UNKNOWN' };
  } catch {
    return empty();
  }
}

/** App-owned queue: a lost create receipt must survive route changes and reloads. */
export function createNoteCreation({
  request = api,
  key = mutationKey,
  storage = noteDraftStorage(),
  onConfirmed = () => {},
  canStart = () => true,
} = {}) {
  let state = restore(storage);
  let inFlight = false;
  const listeners = new Set();

  function publish(next) {
    state = next;
    try {
      // Keep protected titles, tags and paths out of reload storage, including on retries.
      if (!state.privateNote && state.args && ['saving', 'unknown'].includes(state.phase))
        storage?.setItem(STORAGE, JSON.stringify({ scope: state.scope, args: state.args }));
      else storage?.removeItem(STORAGE);
    } catch {
      // The exact in-memory request remains available.
    }
    for (const listener of listeners) listener();
  }

  async function send(scope, args, privateNote) {
    if (inFlight) return;
    const replaying = state.phase === 'unknown';
    Object.freeze(args.data);
    Object.freeze(args);
    inFlight = true;
    const saving = { ...empty(), scope, args, privateNote, phase: 'saving' };
    publish(saving);
    try {
      const result = await request('create', args);
      // A receipt issued before a folder lock must not repopulate the new view.
      if (state !== saving) throw new LifeOSApiError('OUTCOME_UNKNOWN');
      const record = result?.record;
      if (
        !/^los_[a-f0-9]{32}$/.test(record?.id || '') ||
        record.revision !== 1 ||
        record.archived_at ||
        record.title !== args.title.trim() ||
        record.data?.body !== '' ||
        !scopeMatches(scope, record) ||
        Object.entries(args.data).some(([field, value]) => (record.data[field] ?? null) !== value)
      )
        throw Object.assign(new Error('Invalid note receipt'), { code: 'NETWORK_UNKNOWN' });
      publish({ ...empty(), scope, record, phase: 'created' });
      onConfirmed(record);
    } catch (error) {
      const unknown = unresolvedNoteMutation(error, replaying);
      publish({
        ...empty(),
        scope,
        args,
        privateNote: state.privateNote,
        phase: unknown ? 'unknown' : 'error',
        error: error?.code || 'CREATE_FAILED',
      });
    } finally {
      inFlight = false;
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    invalidateAccess() {
      if (state.args?.data.folder && ['saving', 'unknown'].includes(state.phase))
        publish({ ...state, privateNote: true });
    },
    start(scope, fields, { privateNote = false } = {}) {
      if (inFlight || state.phase === 'unknown' || !canStart()) return;
      const args = {
        ...fields,
        kind: 'JournalEntry',
        mutation_key: key(),
        data: { ...fields.data, body: '' },
      };
      if (!scopeMatches(scope, args)) throw new TypeError('Invalid note scope');
      return send(scope, args, privateNote);
    },
    retry() {
      if (state.phase === 'unknown') return send(state.scope, state.args, state.privateNote);
    },
    reset() {
      if (!inFlight && state.phase !== 'unknown') publish(empty());
    },
  };
}
