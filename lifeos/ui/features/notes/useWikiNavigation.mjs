import { useEffect, useRef, useState } from 'react';
import { createWikiIndex } from './wiki-index.mjs';
import { documentRouteFor } from './notes-routes.mjs';

export function useWikiNavigation({ records, onNavigate, onLocal }) {
  const [index] = useState(createWikiIndex);
  const [linkError, setLinkError] = useState('');
  const alive = useRef(true);
  const generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current++;
    };
  }, []);
  const wiki = {
    suggest: async (query) => {
      try {
        return await index.suggest(query);
      } catch {
        return [];
      }
    },
    resolve: async (target) => {
      try {
        const note = await index.resolve(target);
        return note ? { target: note.id, label: note.title, status: 'resolved' } : null;
      } catch {
        return null;
      }
    },
    async open(target) {
      const current = ++generation.current;
      try {
        const note = await index.resolve(target);
        if (!alive.current || current !== generation.current) return;
        const route = documentRouteFor(note);
        if (!route) {
          setLinkError('Note unavailable, ambiguous, or outside the loaded title index.');
          return;
        }
        setLinkError('');
        if (onLocal && records.some((row) => row.id === note.id)) onLocal(note);
        else onNavigate(route);
      } catch {
        if (alive.current && current === generation.current)
          setLinkError('Could not open linked note.');
      }
    },
    backlinks: (record) => index.backlinks(record),
  };
  return { wiki, linkError };
}
