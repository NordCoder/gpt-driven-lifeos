// Store only operation identity, never record content or credentials.
// The live mutation owner retains the full frozen request in memory.
const STORAGE_KEY = 'lifeos.pending-mutations.v1';
const operations = new Set([
  'create',
  'update',
  'note_replace',
  'archive',
  'restore',
  'complete_tree',
  'restore_tree',
  'move_tree',
  'move_note_folder',
  'archive_note_folder',
  'subject_notes_cleanup',
  'attachment_upload',
  'attachment_remove',
]);

/** @typedef {{key: string, operation: string, id?: string, at: number}} MutationMarker */
/** @param {unknown} value @returns {value is MutationMarker} */
function validMarker(value) {
  if (!value || typeof value !== 'object') return false;
  return (
    'key' in value &&
    typeof value.key === 'string' &&
    /^[a-zA-Z0-9_-]{1,160}$/.test(value.key) &&
    'operation' in value &&
    typeof value.operation === 'string' &&
    operations.has(value.operation) &&
    'at' in value &&
    typeof value.at === 'number' &&
    Number.isFinite(value.at) &&
    (!('id' in value) || (typeof value.id === 'string' && /^los_[a-f0-9]{32}$/.test(value.id)))
  );
}

/** @param {Storage | null} storage */
export function createMutationMarkers(storage) {
  /** @type {Map<string, MutationMarker>} */
  const entries = new Map();
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(saved))
      for (const value of saved) {
        if (validMarker(value)) {
          const { key, operation, id, at } = value;
          entries.set(key, { key, operation, ...(id ? { id } : {}), at });
        }
      }
  } catch {
    // Storage is best-effort; do not prevent normal in-memory recovery.
  }
  const persist = () => {
    try {
      if (entries.size) storage?.setItem(STORAGE_KEY, JSON.stringify([...entries.values()]));
      else storage?.removeItem(STORAGE_KEY);
    } catch {
      // The reload warning is advisory, never a condition for committing data.
    }
  };
  return {
    /** @param {string} operation @param {unknown} args */
    begin(operation, args) {
      if (!operations.has(operation) || !args || typeof args !== 'object') return null;
      if (!('mutation_key' in args) || typeof args.mutation_key !== 'string') return null;
      const key = args.mutation_key;
      const id = 'id' in args && typeof args.id === 'string' ? args.id : undefined;
      const marker = {
        key,
        operation,
        at: Date.now(),
        ...(id && /^los_[a-f0-9]{32}$/.test(id) ? { id } : {}),
      };
      if (!validMarker(marker)) return null;
      const prior = entries.has(key);
      if (!prior) {
        entries.set(key, marker);
        persist();
      }
      return { key, prior };
    },
    /** @param {string} key */
    settle(key) {
      entries.delete(key);
      persist();
    },
    list: () => [...entries.values()],
  };
}

function browserStorage() {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const markers = createMutationMarkers(browserStorage());
/** @type {Set<string>} */
const live = new Set();
function warnBeforeUnload(/** @type {BeforeUnloadEvent} */ event) {
  if (!live.size) return;
  event.preventDefault();
  event.returnValue = '';
}

/** @param {string} operation @param {unknown} args */
export function beginMutation(operation, args) {
  const marker = markers.begin(operation, args);
  if (marker && typeof window !== 'undefined') {
    live.add(marker.key);
    window.addEventListener('beforeunload', warnBeforeUnload);
  }
  return marker;
}

/** @param {string} key */
export function settleMutation(key) {
  markers.settle(key);
  live.delete(key);
  if (!live.size && typeof window !== 'undefined')
    window.removeEventListener('beforeunload', warnBeforeUnload);
}

export const interruptedMutations = () => markers.list().filter((entry) => !live.has(entry.key));

/** @param {string} key */
export function acknowledgeInterruptedMutation(key) {
  if (live.has(key)) return false;
  settleMutation(key);
  return true;
}
