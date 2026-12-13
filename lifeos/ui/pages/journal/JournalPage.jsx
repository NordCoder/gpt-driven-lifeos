import React, { useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { journalIndex, tagsOf } from '../../../domain/journal.mjs';

export function JournalPage({ records, query = '', onOpen, onAdd }) {
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const { notes, folders, tags } = journalIndex(records.JournalEntry || [], folder, tag, query);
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
          onClick={() =>
            onAdd('JournalEntry', {
              data: { ...(tag ? { tags: tag } : {}), ...(folder ? { folder } : {}) },
            })
          }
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
              onClick={() => onOpen('JournalEntry', note)}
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
