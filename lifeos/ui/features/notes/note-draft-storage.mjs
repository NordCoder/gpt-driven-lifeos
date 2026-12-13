import { MAX_NOTE_BODY_CHARACTERS } from '../../../domain/note-limits.mjs';

// Tab-local recovery for user-authored Markdown only. Never store credentials,
// attachment bytes, Telegram messages or complete server records.
const KEY = 'lifeos.note-drafts.v1';
const MAX_BODY = MAX_NOTE_BODY_CHARACTERS;
const validId = (id) => typeof id === 'string' && /^los_[a-f0-9]{32}$/.test(id);
const validBody = (body) => typeof body === 'string' && body.length <= MAX_BODY * 4;
const phases = new Set(['dirty', 'saving', 'unknown', 'error', 'conflict']);

export function noteDraftStorage() {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function checked(entry) {
  const saved = entry?.checkpoint;
  const base = saved?.confirmed;
  if (
    !validId(entry?.id) ||
    typeof entry.title !== 'string' ||
    entry.title.length > 300 ||
    base?.id !== entry.id ||
    base.kind !== 'JournalEntry' ||
    !Number.isSafeInteger(base.revision) ||
    base.revision < 1 ||
    !validBody(base.data?.body) ||
    !validBody(saved.body) ||
    !phases.has(saved.phase)
  )
    return null;
  const args = saved.pending;
  if (
    args != null &&
    (args.id !== entry.id ||
      args.expected_revision !== base.revision ||
      typeof args.mutation_key !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,160}$/.test(args.mutation_key) ||
      !validBody(args.data?.body))
  )
    return null;
  if (!args && ['saving', 'unknown'].includes(saved.phase)) return null;
  // Whitelist the persisted fields, including the exact body-only request.
  return {
    id: entry.id,
    title: entry.title,
    checkpoint: {
      confirmed: {
        id: entry.id,
        kind: 'JournalEntry',
        revision: base.revision,
        data: { body: base.data.body },
      },
      body: saved.body,
      phase: saved.phase,
      error: typeof saved.error === 'string' ? saved.error.slice(0, 100) : null,
      pending: args
        ? {
            id: args.id,
            expected_revision: args.expected_revision,
            mutation_key: args.mutation_key,
            data: { body: args.data.body },
          }
        : null,
    },
  };
}

export function readNoteDrafts(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.map(checked).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function writeNoteDrafts(storage, entries) {
  if (!storage) return false;
  try {
    const values = entries.map(checked);
    if (values.some((entry) => !entry)) return false;
    if (values.length) storage.setItem(KEY, JSON.stringify(values));
    else storage.removeItem(KEY);
    return true;
  } catch {
    // Quota/disabled storage: in-memory recovery and unload guard still work.
    return false;
  }
}
