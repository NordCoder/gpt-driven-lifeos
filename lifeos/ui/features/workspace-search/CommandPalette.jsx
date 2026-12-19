import React, { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SegmentedControl } from '../../shared/ui/SegmentedControl.jsx';
import { CommandIcon } from './CommandIcon.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { Search, ListFilter, X } from 'lucide-react';
import { SearchMatch, SearchExcerpt } from './SearchMatch.jsx';
import {
  commandActions,
  commandResults,
  mergeSearchSources,
  recentSearchResults,
  searchCategories,
  searchCategory,
} from './command-model.mjs';
import { useCommandIndex } from './useCommandIndex.mjs';
import { FilterPreferences } from '../task-filters/useFilterPreferences.mjs';

export function CommandPalette({
  catalog,
  loadedRecords,
  recent = [],
  onRemember,
  viewFilter = null,
  viewTitle,
  onFilter,
  onClose,
  onNavigate,
  onAdd,
  onOpen,
}) {
  const dialog = useRef(null);
  const input = useRef(null);
  const selection = useRef(null);
  const resultsPane = useRef(null);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(null);
  const selectedId = cursor?.id;
  const [mode, setMode] = useState('workspace');
  const [category, setCategory] = useState('all');
  const [localQuery, setLocalQuery] = useState(viewFilter || '');
  const showResults = mode === 'workspace';
  const { index, recentLookup, denied, loading, retry, getRecord } = useCommandIndex(
    dialog,
    recent,
    showResults && query.trim() ? category : null,
  );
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
  const sources = useMemo(
    () => (denied ? {} : mergeSearchSources(catalog, loadedRecords, index)),
    [catalog, loadedRecords, index, denied],
  );
  const recentResults = useMemo(
    () =>
      query.trim() || denied || !recentLookup
        ? []
        : recentSearchResults(recent, recentLookup.records, sources).filter(
            (entry) => category === 'all' || searchCategory(entry.record.kind) === category,
          ),
    [query, recent, sources, category, recentLookup, denied],
  );
  const commands = useMemo(
    () => commandResults(query, catalog, index, { sources, category }),
    [query, catalog, index, sources, category],
  );
  const results = [
    ...(category === 'all' || category === 'other' ? saved : []),
    ...recentResults,
    ...commands,
  ];
  const selected = Math.max(
    0,
    results.findIndex((entry) => entry.id === selectedId),
  );
  const current = results[selected];
  useLayoutEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    node.showModal();
    input.current?.focus();
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport) return;
      node.style.setProperty('--search-viewport-height', viewport.height + 'px');
      node.style.setProperty('--search-viewport-top', viewport.offsetTop + 'px');
      node.toggleAttribute('data-low', viewport.height < 410);
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      selection.current = null;
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      node.close();
      if (document.activeElement !== document.body && !node.contains(document.activeElement))
        return;
      const fallback = [
        previous,
        document.querySelector('.mobile-nav button[aria-expanded]'),
        document.querySelector('.sidebar button[aria-label="Search"]'),
        document.querySelector('.header-search'),
      ].find(
        (element) =>
          element?.isConnected && element.getClientRects().length && !element.closest('[inert]'),
      );
      fallback?.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    if (resultsPane.current) resultsPane.current.scrollTop = 0;
  }, [query, category, mode]);

  // A late response can move the same entry far below the fold. Follow only
  // explicit arrow navigation, so hovering a clipped row never pulls the list.
  useLayoutEffect(() => {
    if (!cursor?.keyboard) return;
    resultsPane.current
      ?.querySelector('.command-result.is-selected')
      ?.scrollIntoView({ block: 'nearest' });
  }, [cursor, selected, index, recentLookup]);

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
        collection = await getRecord(entry.record.collection_id);
        if (collection?.kind !== 'Collection' || collection.archived_at) throw Error();
      } catch {
        if (selection.current !== token || !dialog.current?.isConnected) return;
        selection.current = null;
        setError('Could not load the record. Try again.');
        setLocked(false);
        return;
      }
    }
    if (selection.current !== token || !dialog.current?.isConnected) return;
    onRemember?.(entry);
    close();
    if (entry.filter) preferences.onApply(entry.filter);
    else if (entry.route) onNavigate(entry.route);
    else if (entry.record) onOpen(entry.record.kind, entry.record, collection);
    else if (entry.kind) onAdd(entry.kind);
  }

  function move(delta, horizontal = false) {
    if (!current) return;
    const list = horizontal ? commandActions : results;
    const start = horizontal ? list.findIndex((entry) => entry.id === current.id) : selected;
    const next = (start + delta + list.length) % list.length;
    setCursor({ id: list[next].id, keyboard: true });
  }

  function switchMode(next) {
    setMode(next);
    setError('');
    setCursor(null);
    input.current?.focus();
  }

  function selectCategory(id) {
    setCategory(id);
    switchMode('workspace');
  }

  function applyFilter(value) {
    onFilter?.(value);
    close();
  }

  return (
    <dialog
      ref={dialog}
      className="command-palette workspace-search"
      aria-label="Command palette"
      aria-modal="true"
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
        <div className="command-input">
          <label className="search workspace-search-field">
            <span className="command-glyph">
              {locked ? (
                <Spinner label="Loading record" />
              ) : showResults && loading ? (
                <Spinner label="Searching workspace" />
              ) : (
                <Search size={20} aria-hidden="true" />
              )}
            </span>
            <input
              ref={input}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="search"
              aria-label={showResults ? 'Search all records' : 'Filter this view'}
              placeholder={showResults ? 'Search…' : 'Filter ' + (viewTitle || 'this view') + '…'}
              value={showResults ? query : localQuery}
              disabled={locked}
              onChange={(event) => {
                if (!showResults) {
                  setLocalQuery(event.target.value);
                  return;
                }
                setQuery(event.target.value);
                setCursor(null);
                setError('');
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent?.isComposing) return;
                if (showResults && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                  event.preventDefault();
                  move(event.key === 'ArrowDown' ? 1 : -1);
                } else if (
                  showResults &&
                  !query &&
                  current?.kind &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey &&
                  (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
                ) {
                  event.preventDefault();
                  move(event.key === 'ArrowRight' ? 1 : -1, true);
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  if (showResults) void choose(current);
                  else applyFilter(localQuery.trim());
                }
              }}
            />
          </label>
          {(showResults ? query : localQuery) && !locked && (
            <button
              type="button"
              className="ghost-button search-clear"
              aria-label="Clear search text"
              onClick={() => {
                if (showResults) {
                  setQuery('');
                  setError('');
                  setCursor(null);
                } else setLocalQuery('');
                input.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          className="ghost-button command-close"
          aria-label="Close command palette"
          onClick={close}
        >
          <X size={18} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>
      <div className="command-band">
        <SegmentedControl
          className="command-categories"
          label="Search category"
          options={searchCategories}
          value={showResults ? category : null}
          disabled={locked}
          onChange={selectCategory}
        />
        <select
          className="command-category-picker"
          aria-label="Search category"
          value={showResults ? category : ''}
          disabled={locked}
          onChange={(event) => selectCategory(event.target.value)}
        >
          {!showResults && (
            <option value="" disabled>
              Workspace
            </option>
          )}
          {searchCategories.map(([id, title]) => (
            <option key={id} value={id}>
              {id === 'all' ? 'All categories' : title}
            </option>
          ))}
        </select>
        {viewFilter !== null && (
          <div className="command-modes" role="group" aria-label="Search scope">
            <button
              type="button"
              aria-pressed={!showResults}
              aria-label="This view"
              title="Filter this view"
              disabled={locked}
              onClick={() => switchMode(showResults ? 'view' : 'workspace')}
            >
              <ListFilter aria-hidden="true" size={18} />
              <span className="command-mode-label">This view</span>
              {viewFilter && <span className="search-active-dot" aria-label="Active filter" />}
            </button>
          </div>
        )}
      </div>
      {denied && (
        <p className="form-error" role="alert">
          Search unavailable. Check your access and reopen search.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {showResults ? (
        <>
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {cursor?.keyboard && current?.id === selectedId
              ? current.title +
                ', ' +
                current.detail +
                ', ' +
                (selected + 1) +
                ' of ' +
                results.length
              : ''}
          </span>
          <div
            ref={resultsPane}
            className="command-results"
            data-quick={!query.trim() || undefined}
          >
            {recentResults.length > 0 && <p className="command-section-label">Recent</p>}
            {results.map((entry, position) => {
              const section = position === recentResults.length && recentResults.length > 0;
              return (
                <React.Fragment key={entry.id}>
                  {section && <p className="command-section-label">Quick actions</p>}
                  <button
                    type="button"
                    className={
                      'workspace-search-result command-result' +
                      (position === selected ? ' is-selected' : '')
                    }
                    data-create={entry.kind ? true : undefined}
                    disabled={locked}
                    data-cursor={selectedId === entry.id || undefined}
                    onPointerMove={(event) => {
                      if (event.pointerType !== 'mouse') return;
                      if (cursor?.keyboard || selectedId !== entry.id)
                        setCursor({ id: entry.id, keyboard: false });
                    }}
                    onClick={() => void choose(entry)}
                  >
                    <CommandIcon entry={entry} />
                    <span className="command-result-copy">
                      <span>
                        <SearchMatch text={entry.title} query={query} />
                      </span>
                      <small
                        className={
                          entry.kind || (!entry.record && entry.route) ? 'sr-only' : undefined
                        }
                      >
                        {entry.detail}
                      </small>
                      {entry.record?.kind === 'JournalEntry' && (
                        <SearchExcerpt body={entry.record.data?.body} query={query} />
                      )}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}
            {!results.length && !loading && !denied && !index?.failed.length && (
              <p className="planning-empty">
                {query.trim() ? 'No matches.' : 'Type to search your workspace.'}
              </p>
            )}
            {!query.trim() && recentLookup?.failed && (
              <p className="command-index-warning">Some recent items could not be loaded.</p>
            )}
            {query.trim() && !denied && index?.failed.length > 0 && (
              <div className="command-index-warning">
                <span role="status">Some results couldn’t be loaded.</span>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={locked || loading}
                  onClick={retry}
                >
                  Retry
                </button>
              </div>
            )}
            {query.trim() && !denied && index?.partial.length > 0 && (
              <p className="command-index-warning">
                {index.partial.includes('JournalEntry')
                  ? 'Some records or long notes may be missing.'
                  : 'Some records are outside the search index.'}
              </p>
            )}
          </div>
          <div className="command-hint">↑ ↓ Navigate · Enter Open · Esc Close</div>
        </>
      ) : (
        <div className="command-local-filter">
          <p>Filter this view without changing other pages.</p>
          <div>
            <button className="cancel" type="button" onClick={() => applyFilter('')}>
              Clear filter
            </button>
            <button className="add" type="button" onClick={() => applyFilter(localQuery.trim())}>
              Apply filter
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
