import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { searchRecords } from './search-model.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { documentRouteFor } from '../notes/notes-routes.mjs';

export function SearchPage({ records, partial, onOpen, onNavigate }) {
  const [query, setQuery] = useState('');
  const input = useRef(null);
  const matches = searchRecords(records, query);
  function openResult(record) {
    const route = documentRouteFor(record);
    if (route) onNavigate(route);
    else onOpen(record.kind, record);
  }
  useEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <section className="workspace-search">
      <h2>Search your workspace</h2>
      <label className="search workspace-search-field">
        <Search size={20} aria-hidden="true" />
        <input
          ref={input}
          aria-label="Search all records"
          placeholder="Tasks, projects, labels, notes…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && matches.length === 1) {
              event.preventDefault();
              openResult(matches[0]);
            }
          }}
        />
      </label>
      {Object.values(partial || {}).some(Boolean) && (
        <p className="warning">Search covers the first 250 records of each type.</p>
      )}
      <p className="workspace-search-count" role="status">
        {query.trim() ? `${matches.length} matches` : 'Find records across your workspace.'}
      </p>
      {matches.slice(0, 100).map((record) => (
        <button
          key={record.id}
          className="workspace-search-result"
          onClick={() => openResult(record)}
        >
          <RecordAppearance record={record} />
          <span>{record.title}</span>
          <small>{kindLabels[record.kind] || record.kind}</small>
        </button>
      ))}
      {matches.length > 100 && <p className="warning">Refine your search to see more results.</p>}
    </section>
  );
}
