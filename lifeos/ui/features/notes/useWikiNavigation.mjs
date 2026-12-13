import { useEffect, useRef, useState } from 'react';
import { createWikiIndex } from './wiki-index.mjs';
import { documentRouteFor } from './notes-routes.mjs';

export function useWikiNavigation({ records, onNavigate, onLocal }) {
  const [index] = useState(createWikiIndex);
  const [linkError, setLinkError] = useState('');
  const lifecycle = useRef({ alive: true, generation: 0 });
  useEffect(() => {
    const lifetime = lifecycle.current;
    lifetime.alive = true;
    return () => {
      lifetime.alive = false;
      lifetime.generation++;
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
      const current = ++lifecycle.current.generation;
      try {
        const note = await index.resolve(target);
        if (!lifecycle.current.alive || current !== lifecycle.current.generation) return;
        const route = documentRouteFor(note);
        if (!route) {
          setLinkError('Note unavailable, ambiguous, or outside the loaded title index.');
          return;
        }
        setLinkError('');
        if (onLocal && records.some((row) => row.id === note.id)) onLocal(note);
        else onNavigate(route);
      } catch {
        if (lifecycle.current.alive && current === lifecycle.current.generation)
          setLinkError('Could not open linked note.');
      }
    },
    backlinks: (record) => index.backlinks(record),
  };
  return { wiki, linkError };
}
