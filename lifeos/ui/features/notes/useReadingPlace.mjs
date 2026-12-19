import { useLayoutEffect, useState } from 'react';
import { pathWithin } from '../../../domain/journal.mjs';

// This map lives only as long as one notes workspace. Never keep document
// text, CodeMirror states or references to a protected note in a bookmark.
export function useReadingPlaces(records, locks) {
  const [places] = useState(() => new Map());
  useLayoutEffect(() => {
    if (!places.size) return;
    const stale = new Set(places.keys());
    for (const note of records) {
      const entry = places.get(note.id);
      if (!entry || note.archived_at || entry.revision !== note.revision) continue;
      if (!locks.some((lock) => pathWithin(note.data.folder, lock.path))) stale.delete(note.id);
    }
    for (const id of stale) places.delete(id);
  }, [records, locks, places]);
  return places;
}

function readingEdge(reader) {
  const padding = parseFloat(getComputedStyle(reader).scrollPaddingTop) || 0;
  return reader.getBoundingClientRect().top + padding;
}

export function useReadingPlace({ places, reader, id, revision, editorApi }) {
  const [initial] = useState(() => {
    const saved = places?.get(id);
    return saved?.revision === revision ? saved : null;
  });
  const [mode, setMode] = useState(initial?.mode ?? 'live');
  const [editingMode, setEditingMode] = useState(initial?.editingMode ?? 'live');

  useLayoutEffect(() => {
    const node = reader?.current;
    if (!node || !places) return;
    const editor = editorApi.current;
    return () => {
      const top = Math.max(0, node.scrollTop);
      if (top === 0 && mode === 'live') {
        places.delete(id);
        return;
      }
      const anchor = top > 0 && mode !== 'reading' ? editor?.readAnchor(readingEdge(node)) : null;
      places.set(id, { revision, top, anchor, mode, editingMode });
    };
  }, [places, reader, editorApi, id, revision, mode, editingMode]);

  useLayoutEffect(() => {
    const node = reader?.current;
    if (!node || !places || !initial?.top || initial.revision !== revision) return;
    const editor = editorApi.current;
    if (!editor || !initial.anchor) {
      node.scrollTop = initial.top;
      return;
    }
    // CodeMirror first estimates unrendered blocks, then measures wrapped
    // lines. Settle before paint when possible and yield immediately to input.
    let frame;
    let remaining = 6;
    let stable = 0;
    const events = ['pointerdown', 'wheel', 'keydown'];
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const event of events) node.removeEventListener(event, stop);
    };
    const adjust = () => {
      const delta = editor.anchorDelta(initial.anchor, readingEdge(node));
      if (delta === null) return stop();
      if (Math.abs(delta) > 1) {
        node.scrollTop += delta;
        stable = 0;
      } else stable++;
      if (--remaining && stable < 2) frame = requestAnimationFrame(adjust);
      else stop();
    };
    for (const event of events) node.addEventListener(event, stop, { passive: true });
    adjust();
    return stop;
  }, [places, reader, editorApi, initial, revision]);

  function changeMode(next) {
    if (next !== 'reading') setEditingMode(next);
    setMode(next);
  }
  return { mode, editingMode, changeMode };
}
