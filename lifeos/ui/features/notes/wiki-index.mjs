import { api } from '../../shared/api/client.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { markdown } from './markdown-engine.mjs';
import { resolveNoteLink, suggestNoteLinks } from './note-links.mjs';

const ID = /^los_[a-f0-9]{32}$/;

export function wikiTargets(source) {
  if (!source?.includes('[[')) return [];
  const targets = new Set();
  markdown.walkTokens(markdown.lexer(source || ''), (token) => {
    if (token.type === 'lifeosWiki' && token.target) targets.add(token.target);
  });
  return [...targets];
}

export function findBacklinks(records, target, partial = false) {
  return records.filter((note) => {
    if (note.id === target.id || note.archived_at) return false;
    return wikiTargets(note.data?.body).some(
      (value) =>
        value === target.id || (!partial && resolveNoteLink(records, value)?.id === target.id),
    );
  });
}

// Read on demand only. Do not fetch every document for every typed character.
export function createWikiIndex({ list = readAll, request = api, now = Date.now } = {}) {
  let cached = null;
  let pending = null;
  let expires = 0;
  async function index() {
    if (cached && now() < expires) return cached;
    if (pending) return pending;
    pending = Promise.resolve()
      .then(() => list({ kind: 'JournalEntry', note_index: true }))
      .then((result) => {
        cached = result;
        expires = now() + 15000;
        return result;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }
  async function resolve(target) {
    if (typeof target !== 'string' || target.length > 300) return null;
    const value = target.trim();
    if (ID.test(value)) {
      const record = await request('note_stat', { id: value });
      return record?.id === value && record.kind === 'JournalEntry' && !record.archived_at
        ? record
        : null;
    }
    const { items, partial } = await index();
    return partial ? null : resolveNoteLink(items, value);
  }
  return {
    resolve,
    async suggest(query) {
      const { items } = await index();
      return suggestNoteLinks(items, query);
    },
    async backlinks(target) {
      // A title lookup may be in flight. Backlinks need a separate, fresh scan of actual text.
      const { items, partial } = await list({ kind: 'JournalEntry' });
      return {
        items: findBacklinks(items, target, partial),
        partial: partial || items.some((note) => note.body_omitted),
      };
    },
  };
}
