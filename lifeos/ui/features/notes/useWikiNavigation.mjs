import { useLayoutEffect, useRef, useState } from 'react';
import { useNotice } from '../../shared/ui/useNotice.mjs';
import { createWikiIndex } from './wiki-index.mjs';
import { unresolvedNoteLink } from './note-links.mjs';
import { documentRouteFor } from './notes-routes.mjs';

export function useWikiNavigation({ sourceId, records, onNavigate, onLocal }) {
  const [index] = useState(createWikiIndex);
  const [linkError, setLinkError] = useNotice();
  const lifecycle = useRef({ alive: true, generation: 0 });
  // The explorer stays mounted when the user changes documents. Invalidate the previous
  // document's pending navigation before a late answer can replace the new selection.
  useLayoutEffect(() => {
    setLinkError('');
    const lifetime = lifecycle.current;
    lifetime.alive = true;
    return () => {
      lifetime.alive = false;
      lifetime.generation++;
    };
  }, [sourceId, setLinkError]);
  const wiki = {
    suggest: async (query) => {
      try {
        return await index.suggest(query);
      } catch {
        return [];
      }
    },
    resolve: async (target) => {
      const note = await index.resolve(target).catch(() => null);
      return note
        ? { target: note.id, label: note.title, status: 'resolved' }
        : unresolvedNoteLink(target);
    },
    async open(target) {
      const current = ++lifecycle.current.generation;
      try {
        const note = await index.resolve(target);
        if (!lifecycle.current.alive || current !== lifecycle.current.generation) return;
        const route = documentRouteFor(note);
        if (!route) {
          setLinkError('Note unavailable or name ambiguous.', 6000);
          return;
        }
        setLinkError('');
        if (onLocal && records.some((row) => row.id === note.id)) onLocal(note);
        else onNavigate(route);
      } catch {
        if (lifecycle.current.alive && current === lifecycle.current.generation)
          setLinkError('Could not open linked note.', 6000);
      }
    },
    backlinks: (record) => index.backlinks(record),
  };
  return { wiki, linkError, dismissLinkError: () => setLinkError('') };
}
