import React, { useState } from 'react';
import { SearchField } from '../../shared/ui/SearchField.jsx';
import { SearchMatch, SearchExcerpt } from './SearchMatch.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { searchRecords } from './search-model.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { documentRouteFor } from '../notes/notes-routes.mjs';

export function SearchPage({ records, partial, onOpen, onNavigate }) {
  const [query, setQuery] = useState('');
  const incomplete = Object.values(partial || {}).some(Boolean);
  const matches = searchRecords(records, query);
  function openResult(record) {
    const route = documentRouteFor(record);
    if (route) onNavigate(route);
    else onOpen(record.kind, record);
  }
  return (
    <section className="workspace-search">
      <SearchField
        autoFocus
        aria-label="Search all records"
        placeholder="Tasks, projects, labels, notes…"
        value={query}
        onChange={setQuery}
        onSubmit={() => {
          if (!incomplete && matches.length === 1) openResult(matches[0]);
        }}
      />
      {incomplete && (
        <p className="warning" role="status">
          Search is partial. Some records or long note bodies are outside the search index.
        </p>
      )}
      {query.trim() && (
        <p className="workspace-search-count" role="status">
          {matches.length
            ? `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`
            : incomplete
              ? 'No matches in loaded records'
              : 'No matches'}
        </p>
      )}
      {matches.slice(0, 100).map((record) => (
        <button
          key={record.id}
          className="workspace-search-result"
          onClick={() => openResult(record)}
        >
          <RecordAppearance record={record} />
          <span>
            <SearchMatch text={record.title} query={query} />
            {record?.kind === 'JournalEntry' && (
              <SearchExcerpt body={record.data?.body} query={query} />
            )}
          </span>
          <small>{kindLabels[record.kind] || record.kind}</small>
        </button>
      ))}
      {matches.length > 100 && <p className="warning">Refine your search to see more results.</p>}
    </section>
  );
}
