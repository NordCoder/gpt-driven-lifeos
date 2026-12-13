import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { noteDraftStorage } from './note-draft-storage.mjs';
import { noteDefaults, validFolder, vaultScopeOf } from '../../../domain/journal.mjs';
import { parseNotesRoute } from './notes-routes.mjs';

const STORAGE = 'lifeos.folder-mutation.v1';
const empty = () => ({ phase: 'idle', operation: null, args: null, error: null });
const validId = (id) => typeof id === 'string' && /^los_[a-f0-9]{32}$/.test(id);

function checked(value) {
  const { operation, args, scope } = value || {};
  const space = parseNotesRoute(scope || '');
  if (!space || !args || !/^ui_[a-f0-9]{32}$/.test(args.mutation_key)) return null;
  if (operation === 'create') {
    if (!validFolder(args.data?.folder)) return null;
    const defaults = noteDefaults(space.type, space.ownerId);
    return {
      scope,
      operation,
      args: {
        ...defaults,
        kind: 'NoteFolder',
        title: args.data.folder.split('/').at(-1),
        data: { ...defaults.data, folder: args.data.folder },
        mutation_key: args.mutation_key,
      },
    };
  }
  if (
    !validId(args.id) ||
    !Number.isSafeInteger(args.expected_revision) ||
    args.expected_revision < 1
  )
    return null;
  const base = {
    id: args.id,
    expected_revision: args.expected_revision,
    mutation_key: args.mutation_key,
  };
  if (operation === 'archive') return { scope, operation, args: base };
  if (operation !== 'update') return null;
  const path = args.data?.folder;
  if (path !== null && !validFolder(path)) return null;
  if (args.title !== undefined && (!path || args.title !== path.split('/').at(-1))) return null;
  return {
    scope,
    operation,
    args: {
      ...base,
      ...(args.title !== undefined && { title: args.title }),
      data: { folder: path },
    },
  };
}

export function createFolderMutations({
  request = api,
  key = mutationKey,
  storage = noteDraftStorage(),
  onConfirmed = () => {},
} = {}) {
  let state = empty();
  try {
    const saved = checked(JSON.parse(storage?.getItem(STORAGE) || 'null'));
    if (saved) state = { ...saved, phase: 'unknown', error: 'NETWORK_UNKNOWN' };
  } catch {
    // Invalid or unavailable storage does not create a request.
  }
  const listeners = new Set();
  function publish(next) {
    state = next;
    try {
      if (['saving', 'unknown'].includes(next.phase))
        storage?.setItem(STORAGE, JSON.stringify(next));
      else storage?.removeItem(STORAGE);
    } catch {
      // Retain the exact request in memory.
    }
    for (const listener of listeners) listener();
  }

  async function send(intent) {
    const args = intent.args;
    if (args.data) Object.freeze(args.data);
    Object.freeze(args);
    publish({ ...intent, phase: 'saving', error: null });
    try {
      const result = await request(intent.operation, intent.args);
      const record = result?.record;
      const scope = vaultScopeOf(record);
      const expected = parseNotesRoute(intent.scope);
      const { operation } = intent;
      const folder = operation === 'create' || operation === 'archive' || args.title !== undefined;
      if (
        !validId(record?.id) ||
        !Number.isSafeInteger(record.revision) ||
        record.revision < 1 ||
        !record.data ||
        record.kind !== (folder ? 'NoteFolder' : 'JournalEntry') ||
        scope?.type !== expected.type ||
        scope.ownerId !== expected.ownerId ||
        (args.id && record.id !== args.id) ||
        (args.expected_revision && record.revision <= args.expected_revision) ||
        (operation === 'archive' ? !record.archived_at : Boolean(record.archived_at)) ||
        (args.data && (record.data.folder ?? null) !== args.data.folder) ||
        (args.title !== undefined && record.title !== args.title)
      )
        throw Object.assign(new Error('Invalid folder receipt'), { code: 'NETWORK_UNKNOWN' });
      onConfirmed(record);
      publish(empty());
    } catch (error) {
      publish({
        ...intent,
        phase: isUnknownOutcome(error) ? 'unknown' : 'error',
        error: error?.code || 'FOLDER_CHANGE_FAILED',
      });
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(scope, operation, args) {
      if (['saving', 'unknown'].includes(state.phase)) return;
      const intent = checked({ scope, operation, args: { ...args, mutation_key: key() } });
      if (!intent) throw new TypeError('Invalid folder operation');
      return send(intent);
    },
    retry() {
      if (state.phase === 'unknown') {
        const { scope, operation, args } = state;
        return send({ scope, operation, args });
      }
    },
    dismiss() {
      if (state.phase === 'error') publish(empty());
    },
  };
}
