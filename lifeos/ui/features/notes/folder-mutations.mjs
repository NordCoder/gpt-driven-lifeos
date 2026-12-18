import { api, LifeOSApiError, mutationKey } from '../../shared/api/client.mjs';
import { unresolvedNoteMutation } from './note-mutation-outcome.mjs';
import { noteDraftStorage } from './note-draft-storage.mjs';
import {
  MAX_FOLDER_MOVE_RECORDS,
  noteDefaults,
  pathWithin,
  relocatedFolderPath,
  validFolder,
  vaultScopeOf,
} from '../../../domain/journal.mjs';
import { parseNotesRoute } from './notes-routes.mjs';

const STORAGE = 'lifeos.folder-mutation.v1';
const empty = () => ({ phase: 'idle', operation: null, args: null, error: null });
const validId = (id) => typeof id === 'string' && /^los_[a-f0-9]{32}$/.test(id);

function checked(value) {
  const { operation, args, scope } = value || {};
  const space = parseNotesRoute(scope || '');
  if (!space || !args || !/^ui_[a-f0-9]{32}$/.test(args.mutation_key)) return null;
  const archive = operation === 'archive_note_folder';
  if (archive || operation === 'move_note_folder') {
    const { source, destination, members } = args;
    if (
      !validFolder(source) ||
      (!archive && !relocatedFolderPath(source, source, destination)) ||
      !Array.isArray(members) ||
      !members.length ||
      members.length > MAX_FOLDER_MOVE_RECORDS
    )
      return null;
    const ids = new Set();
    const clean = [];
    for (const member of members) {
      if (
        !validId(member?.id) ||
        ids.has(member.id) ||
        !Number.isSafeInteger(member.expected_revision) ||
        member.expected_revision < 1 ||
        !['JournalEntry', 'NoteFolder'].includes(member.kind) ||
        !validFolder(member.folder) ||
        !pathWithin(member.folder, source) ||
        (!archive && !relocatedFolderPath(member.folder, source, destination))
      )
        return null;
      ids.add(member.id);
      clean.push({
        id: member.id,
        expected_revision: member.expected_revision,
        kind: member.kind,
        folder: member.folder,
      });
    }
    return {
      scope,
      operation,
      args: {
        note_scope: space.type,
        ...(space.ownerId && { note_owner_id: space.ownerId }),
        source,
        ...(!archive && { destination }),
        members: clean,
        mutation_key: args.mutation_key,
      },
    };
  }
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
        data: {
          ...defaults.data,
          folder: args.data.folder,
          ...(args.data.favorite === true && { favorite: true }),
        },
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
  if (operation === 'archive' || operation === 'archive_note')
    return { scope, operation, args: base };
  if (
    ['favorite_note', 'favorite_folder'].includes(operation) &&
    typeof args.data?.favorite === 'boolean'
  )
    return { scope, operation, args: { ...base, data: { favorite: args.data.favorite } } };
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
  onGroupConfirmed = (records) => records.forEach(onConfirmed),
  canStart = () => true,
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
      if (!next.private && ['saving', 'unknown'].includes(next.phase))
        storage?.setItem(STORAGE, JSON.stringify(next));
      else storage?.removeItem(STORAGE);
    } catch {
      // Retain the exact request in memory.
    }
    for (const listener of listeners) listener();
  }

  async function send(intent) {
    const args = intent.args;
    const replaying = state.phase === 'unknown';
    if (args.data) Object.freeze(args.data);
    if (args.members) {
      args.members.forEach(Object.freeze);
      Object.freeze(args.members);
    }
    Object.freeze(args);
    const saving = { ...intent, phase: 'saving', error: null };
    publish(saving);
    try {
      // The queue distinguishes notes from folder markers for receipt validation.
      const deletingNote = intent.operation === 'archive_note';
      const result = await request(
        deletingNote
          ? 'archive'
          : intent.operation.startsWith('favorite_')
            ? 'update'
            : intent.operation,
        intent.args,
      );
      if (state !== saving) throw new LifeOSApiError('OUTCOME_UNKNOWN');
      const archive = intent.operation === 'archive_note_folder';
      if (archive || intent.operation === 'move_note_folder') {
        const records = result?.records;
        const expected = parseNotesRoute(intent.scope);
        const members = new Map(args.members.map((member) => [member.id, member]));
        const invalidReceipt = () =>
          Object.assign(new Error('Invalid folder group receipt'), { code: 'NETWORK_UNKNOWN' });
        if (!Array.isArray(records) || records.length !== members.size) throw invalidReceipt();
        for (const record of records) {
          const member = members.get(record?.id);
          const scope = vaultScopeOf(record);
          if (
            !member ||
            record.kind !== member.kind ||
            Boolean(record.archived_at) !== archive ||
            record.revision !== member.expected_revision + 1 ||
            scope?.type !== expected.type ||
            scope.ownerId !== expected.ownerId ||
            record.data?.folder !==
              (archive
                ? member.folder
                : relocatedFolderPath(member.folder, args.source, args.destination)) ||
            (record.kind === 'NoteFolder' && record.title !== record.data.folder.split('/').at(-1))
          )
            throw invalidReceipt();
          members.delete(record.id);
        }
        onGroupConfirmed(records, intent.scope);
        publish(empty());
        return;
      }
      const record = result?.record;
      const scope = vaultScopeOf(record);
      const expected = parseNotesRoute(intent.scope);
      const { operation } = intent;
      const folder =
        operation === 'favorite_folder' ||
        operation === 'create' ||
        operation === 'archive' ||
        args.title !== undefined;
      if (
        !validId(record?.id) ||
        !Number.isSafeInteger(record.revision) ||
        record.revision < 1 ||
        !record.data ||
        record.kind !== (folder ? 'NoteFolder' : 'JournalEntry') ||
        scope?.type !== expected.type ||
        scope.ownerId !== expected.ownerId ||
        (args.id && record.id !== args.id) ||
        record.revision !== (args.expected_revision ? args.expected_revision + 1 : 1) ||
        (operation === 'archive' || deletingNote
          ? !record.archived_at
          : Boolean(record.archived_at)) ||
        (args.data &&
          Object.hasOwn(args.data, 'folder') &&
          (record.data.folder ?? null) !== args.data.folder) ||
        (args.data?.favorite !== undefined && record.data.favorite !== args.data.favorite) ||
        (args.title !== undefined && record.title !== args.title)
      )
        throw Object.assign(new Error('Invalid folder receipt'), { code: 'NETWORK_UNKNOWN' });
      if (deletingNote) onGroupConfirmed([record], intent.scope);
      else onConfirmed(record);
      publish(empty());
    } catch (error) {
      const unresolved = unresolvedNoteMutation(error, replaying);
      publish({
        ...intent,
        private: state.private,
        phase: unresolved ? 'unknown' : 'error',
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
    invalidateAccess() {
      if (['saving', 'unknown'].includes(state.phase)) publish({ ...state, private: true });
    },
    start(scope, operation, args, isPrivate = false) {
      if (['saving', 'unknown'].includes(state.phase) || !canStart()) return;
      const intent = checked({ scope, operation, args: { ...args, mutation_key: key() } });
      if (!intent) throw new TypeError('Invalid folder operation');
      return send(isPrivate ? { ...intent, private: true } : intent);
    },
    retry() {
      if (state.phase === 'unknown') {
        const { scope, operation, args } = state;
        return send({ scope, operation, args, private: state.private });
      }
    },
    dismiss() {
      if (state.phase === 'error') publish(empty());
    },
  };
}
