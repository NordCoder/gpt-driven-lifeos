import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SegmentedControl } from '../../shared/ui/SegmentedControl.jsx';
import { Icon } from '../../shared/ui/Icon.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { Circle, FileText, ArrowRight, Plus, Search, X } from 'lucide-react';
import { SearchMatch, SearchExcerpt } from './SearchMatch.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { supportsAppearance } from '../../../domain/appearance.mjs';
import { api } from '../../shared/api/client.mjs';
import {
  commandResults,
  loadCommandIndex,
  loadRecentRecords,
  mergeSearchSources,
  recentSearchResults,
  searchCategories,
  searchCategory,
} from './command-model.mjs';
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
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState('workspace');
  const [category, setCategory] = useState('all');
  const [localQuery, setLocalQuery] = useState(viewFilter || '');
  const [started, setStarted] = useState(false);
  const [recentLookup, setRecentLookup] = useState(null);
  const [denied, setDenied] = useState(false);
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
  const sources = useMemo(
    () => (denied ? {} : mergeSearchSources(catalog, loadedRecords, index)),
    [catalog, loadedRecords, index, denied],
  );
  const recentResults = useMemo(
    () =>
      query.trim() || denied || !recentLookup
        ? []
        : recentSearchResults(recent, recentLookup.records, sources).filter(
            (entry) => category === 'all' || searchCategory(entry) === category,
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
  const showResults = mode === 'workspace';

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

  useEffect(() => {
    if (!recent.length) return;
    let active = true;
    void loadRecentRecords(recent).then(
      (result) => {
        if (active) setRecentLookup(result);
      },
      () => {
        if (active) setDenied(true);
      },
    );
    return () => {
      active = false;
    };
  }, [recent]);

  useEffect(() => {
    if (!started || denied) return;
    let active = true;
    void loadCommandIndex(undefined, () => active).then(
      (result) => {
        if (active) setIndex(result);
      },
      () => {
        if (active) setDenied(true);
      },
    );
    return () => {
      active = false;
    };
  }, [started, denied]);

  const loading =
    !denied && (query.trim() ? started && !index : recent.length > 0 && !recentLookup);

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

  const move = (delta) => {
    if (!results.length) return;
    const next = (Math.min(selected, results.length - 1) + delta + results.length) % results.length;
    setSelectedId(results[next].id);
    dialog.current?.querySelectorAll('.command-result')[next]?.scrollIntoView({ block: 'nearest' });
  };

  function switchMode(next) {
    setMode(next);
    setError('');
    setSelectedId(null);
    input.current?.focus();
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
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-label={showResults ? 'Search all records' : 'Filter this view'}
            placeholder={
              showResults ? 'Search workspace…' : 'Filter ' + (viewTitle || 'this view') + '…'
            }
            value={showResults ? query : localQuery}
            disabled={locked}
            onChange={(event) => {
              if (!showResults) {
                setLocalQuery(event.target.value);
                return;
              }
              setQuery(event.target.value);
              setSelectedId(null);
              setError('');
              if (event.target.value.trim()) setStarted(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent?.isComposing) return;
              if (showResults && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                event.preventDefault();
                move(event.key === 'ArrowDown' ? 1 : -1);
              } else if (event.key === 'Enter') {
                event.preventDefault();
                if (showResults) void choose(results[selected]);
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
                setSelectedId(null);
              } else setLocalQuery('');
              input.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
        {locked ? (
          <Spinner label="Loading record" />
        ) : showResults && loading ? (
          <Spinner label="Searching workspace" />
        ) : null}
        <button
          type="button"
          className="ghost-button command-close"
          aria-label="Close command palette"
          onClick={close}
        >
          <X size={18} aria-hidden="true" />
          <span>Cancel</span>
        </button>
      </div>
      {viewFilter !== null && (
        <div className="command-modes" role="group" aria-label="Search scope">
          <button
            type="button"
            aria-pressed={showResults}
            disabled={locked}
            onClick={() => switchMode('workspace')}
          >
            Workspace
          </button>
          <button
            type="button"
            aria-pressed={!showResults}
            disabled={locked}
            onClick={() => switchMode('view')}
          >
            This view
            {viewFilter && <span className="search-active-dot" aria-label="Active filter" />}
          </button>
        </div>
      )}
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
          <SegmentedControl
            label="Search category"
            options={searchCategories}
            value={category}
            disabled={locked}
            onChange={(id) => {
              setCategory(id);
              setSelectedId(null);
            }}
          />
          <div className="command-results">
            {recentResults.length > 0 && <p className="command-section-label">Recent</p>}
            {results.map((entry, position) => {
              const Glyph =
                entry.record?.kind === 'Task'
                  ? Circle
                  : entry.kind
                    ? Plus
                    : entry.route && !entry.record
                      ? ArrowRight
                      : FileText;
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
                    onMouseEnter={() => setSelectedId(entry.id)}
                    onClick={() => void choose(entry)}
                  >
                    {entry.icon ? (
                      <Icon name={entry.icon} />
                    ) : supportsAppearance(entry.record?.kind) ? (
                      <RecordAppearance
                        record={entry.record}
                        fallback={entry.record.kind === 'Area' ? 'areas' : 'projects'}
                      />
                    ) : (
                      <Glyph size={18} aria-hidden="true" />
                    )}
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
            {!results.length && !loading && !denied && (
              <p className="planning-empty">
                {query.trim() ? 'No matches.' : 'Type to search your workspace.'}
              </p>
            )}
          </div>
          {!query.trim() && recentLookup?.failed && (
            <p className="warning">Some recent items could not be loaded.</p>
          )}
          {query.trim() && index && (index.partial.length > 0 || index.failed.length > 0) && (
            <p className="warning">
              Search is partial. Some records or long note bodies are outside the search index.
            </p>
          )}
          <div className="command-hint">↑ ↓ Navigate · Enter Open · Esc Close</div>
        </>
      ) : (
        <div className="command-local-filter">
          <p>Filter only the current view. Other pages and records are unchanged.</p>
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
