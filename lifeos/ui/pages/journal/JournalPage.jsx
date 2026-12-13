import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { FileText, Plus } from 'lucide-react';
import { journalIndex, tagsOf } from '../../../domain/journal.mjs';
import { NewNoteForm } from '../../features/notes/NewNoteForm.jsx';
import { documentRouteFor } from '../../features/notes/notes-routes.mjs';

export function JournalPage({ records, query = '', creation, onNavigate }) {
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const [creating, setCreating] = useState(false);
  const state = useSyncExternalStore(creation.subscribe, creation.getSnapshot);
  const ownPending = state.scope === 'journal' && ['saving', 'unknown'].includes(state.phase);
  useEffect(() => {
    if (state.scope !== 'journal' || state.phase !== 'created') return;
    if (!records.JournalEntry?.some((note) => note.id === state.record.id)) return;
    const route = documentRouteFor(state.record);
    if (!route) return;
    creation.reset();
    setCreating(false);
    onNavigate(route);
  }, [state, records, creation, onNavigate]);
  const { notes, folders, tags } = journalIndex(records.JournalEntry || [], folder, tag, query);
  if (creating || ownPending) {
    return (
      <section className="data-view journal-list">
        <NewNoteForm
          creation={creation}
          scope="journal"
          folder={folder}
          tag={tag}
          onCancel={() => {
            creation.reset();
            setCreating(false);
          }}
        />
      </section>
    );
  }
  return (
    <section className="data-view browse-list directory-list journal-list">
      <div className="browse-group-heading">
        <select
          aria-label="Filter folder"
          value={folder}
          onChange={(event) => setFolder(event.target.value)}
        >
          <option value="">All folders</option>
          {folder && !folders.includes(folder) && <option>{folder}</option>}
          {folders.map((path) => (
            <option key={path}>{path}</option>
          ))}
        </select>
        <select
          aria-label="Filter tag"
          value={tag}
          onChange={(event) => setTag(event.target.value)}
        >
          <option value="">All tags</option>
          {tag && !tags.includes(tag) && <option>{tag}</option>}
          {tags.map((label) => (
            <option key={label} value={label}>
              #{label}
            </option>
          ))}
        </select>
        <button
          className="browse-group-add"
          type="button"
          aria-label="New journal entry"
          disabled={['saving', 'unknown'].includes(state.phase)}
          onClick={() => {
            creation.reset();
            setCreating(true);
          }}
        >
          <Plus size={19} />
        </button>
      </div>
      <div className="browse-card">
        {!notes.length && (
          <p className="browse-empty">
            {folder || tag || query ? 'No matching entries' : 'No journal entries yet'}
          </p>
        )}
        {notes.map((note) => {
          const detail = [note.data.folder, ...tagsOf(note.data.tags).map((item) => '#' + item)]
            .filter(Boolean)
            .join(' · ');
          return (
            <button
              key={note.id}
              className="browse-row"
              type="button"
              onClick={() => onNavigate(documentRouteFor(note))}
            >
              <span className="browse-icon">
                <FileText />
              </span>
              <span className="browse-row-label">
                {note.title}
                {detail && <small>{detail}</small>}
              </span>
              <small>{note.data.date}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
