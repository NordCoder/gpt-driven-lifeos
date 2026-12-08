import React, { useContext, useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { commandResults, loadCommandIndex } from './command-model.mjs';
import { FilterPreferences } from '../task-filters/useFilterPreferences.mjs';

export function CommandPalette({ catalog, onClose, onNavigate, onAdd, onOpen }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const selection = useRef(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const preferences = useContext(FilterPreferences);
  const saved = (preferences?.filters || [])
    .filter(
      (filter) =>
        query.trim() &&
        query
          .trim()
          .toLocaleLowerCase()
          .split(/\s+/)
          .every((token) => (filter.name + ' saved filter').toLocaleLowerCase().includes(token)),
    )
    .map((filter) => ({
      id: 'filter:' + filter.id,
      title: filter.name,
      detail: 'Saved filter',
      filter,
    }));
  const results = [...saved, ...commandResults(query, catalog, index)];

  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    node.showModal();
    input.current?.focus();
    return () => {
      selection.current = null;
      node.close();
      if (document.activeElement !== document.body && !node.contains(document.activeElement))
        return;
      const fallback = [
        previous,
        document.querySelector('.mobile-nav button[aria-expanded]'),
        document.querySelector('.sidebar button[aria-label="Search"]'),
      ].find(
        (element) =>
          element?.isConnected && element.getClientRects().length && !element.closest('[inert]'),
      );
      fallback?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!started) return;
    let active = true;
    void loadCommandIndex().then((result) => {
      if (active) setIndex(result);
    });
    return () => {
      active = false;
    };
  }, [started]);

  function close() {
    selection.current = null;
    onClose();
  }

  async function choose(entry) {
    if (!entry || selection.current) return;
    const token = {};
    selection.current = token;
    let collection;
    if (entry.record?.kind === 'CollectionRecord') {
      setLocked(true);
      try {
        collection = (await api('get', { id: entry.record.collection_id })).record;
        if (collection?.kind !== 'Collection' || collection.archived_at) throw Error();
      } catch {
        if (selection.current !== token || !dialog.current?.isConnected) return;
        selection.current = null;
        setError('Could not load the collection. Try again.');
        setLocked(false);
        return;
      }
    }
    if (selection.current !== token || !dialog.current?.isConnected) return;
    close();
    if (entry.filter) preferences.onApply(entry.filter);
    else if (entry.route) onNavigate(entry.route);
    else if (entry.record) onOpen(entry.record.kind, entry.record, collection);
    else if (entry.kind) onAdd(entry.kind);
  }

  const move = (delta) => {
    if (!results.length) return;
    const next = (Math.min(selected, results.length - 1) + delta + results.length) % results.length;
    setSelected(next);
    dialog.current?.querySelectorAll('.command-result')[next]?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <dialog
      ref={dialog}
      className="command-palette workspace-search"
      aria-label="Command palette"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) {
          const bounds = dialog.current.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            close();
        }
      }}
    >
      <div className="command-search-row">
        <label className="search workspace-search-field">
          <Search size={20} aria-hidden="true" />
          <input
            ref={input}
            aria-label="Search all records"
            placeholder="Search or run a command…"
            value={query}
            disabled={locked}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelected(0);
              setError('');
              if (event.target.value.trim()) setStarted(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent?.isComposing) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                move(event.key === 'ArrowDown' ? 1 : -1);
              } else if (event.key === 'Enter') {
                event.preventDefault();
                void choose(results[Math.min(selected, results.length - 1)]);
              }
            }}
          />
        </label>
        <button
          type="button"
          className="ghost-button"
          aria-label="Close command palette"
          onClick={close}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {locked && (
        <p className="command-hint" role="status">
          Loading collection…
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="command-results">
        {results.map((entry, position) => (
          <button
            type="button"
            key={entry.id}
            className={
              'workspace-search-result command-result' +
              (position === Math.min(selected, results.length - 1) ? ' is-selected' : '')
            }
            disabled={locked}
            onMouseEnter={() => setSelected(position)}
            onClick={() => void choose(entry)}
          >
            <span>{entry.title}</span>
            <small>{entry.detail}</small>
          </button>
        ))}
        {!results.length && (
          <p className="planning-empty">{started && !index ? 'Searching…' : 'No matches.'}</p>
        )}
      </div>
      {started && !index && (
        <p className="command-hint" role="status">
          Loading workspace records…
        </p>
      )}
      {index && (index.partial.length > 0 || index.failed.length > 0) && (
        <p className="warning">
          Search is partial. Some sources exceeded the record limit or could not be loaded.
        </p>
      )}
      <div className="command-hint">↑ ↓ Navigate · Enter Open · Esc Close</div>
    </dialog>
  );
}
