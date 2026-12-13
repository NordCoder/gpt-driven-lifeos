import React, { useState } from 'react';
import { ChevronRight, FileText, Folder, Plus, Search } from 'lucide-react';
import { journalIndex } from '../../../domain/journal.mjs';
import { NoteDocument } from './NoteDocument.jsx';
import styles from './NotesWorkspace.module.css';

export function NotesWorkspace({ owner, registry, records, query = '', onAdd, onOpen }) {
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const { notes, folders, tags } = journalIndex(records, folder, tag, search || query);
  const selected = records.find((note) => note.id === selectedId);
  const chooseFolder = (path) => {
    setFolder(path);
    setSelectedId(null);
  };
  if (!owner) return <p>Note space unavailable</p>;
  return (
    <section
      className={styles.workspace + (selected ? ' ' + styles.selected : '')}
      data-notes-workspace=""
    >
      <aside className={styles.list} aria-label="Documents">
        <div className={styles.heading}>
          <div className={styles.owner}>
            {owner.kind === 'Task' && !owner.archived_at ? (
              <button type="button" className="ghost-button" onClick={() => onOpen('Task', owner)}>
                {owner.title}
              </button>
            ) : (
              <strong>{owner.title}</strong>
            )}
            <small>{owner.archived_at ? 'Archived workspace' : 'Documents'}</small>
          </div>
          <button
            type="button"
            className="ghost-button"
            aria-label="New note"
            disabled={Boolean(owner.archived_at)}
            onClick={() =>
              onAdd('JournalEntry', {
                data: { ...(folder ? { folder } : {}), ...(tag ? { tags: tag } : {}) },
              })
            }
          >
            <Plus size={19} aria-hidden="true" />
          </button>
        </div>
        <label className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <input
            aria-label="Search notes"
            placeholder="Search notes"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelectedId(null);
            }}
          />
        </label>
        <div className={styles.folders} aria-label="Note folders">
          <button type="button" aria-pressed={!folder} onClick={() => chooseFolder('')}>
            <Folder size={16} aria-hidden="true" /> All documents
          </button>
          {folders.map((path) => (
            <button
              key={path}
              type="button"
              aria-pressed={folder === path}
              title={path}
              aria-label={path}
              onClick={() => chooseFolder(path)}
            >
              <span className={styles.indent} aria-hidden="true">
                {'· '.repeat(path.split('/').length - 1)}
              </span>
              <Folder size={16} aria-hidden="true" />
              <span>{path.split('/').at(-1)}</span>
            </button>
          ))}
        </div>
        <label className={styles.tag}>
          Tag
          <select
            aria-label="Filter tag"
            value={tag}
            onChange={(event) => {
              setTag(event.target.value);
              setSelectedId(null);
            }}
          >
            <option value="">All tags</option>
            {tag && !tags.includes(tag) && <option>{tag}</option>}
            {tags.map((label) => (
              <option key={label} value={label}>
                #{label}
              </option>
            ))}
          </select>
        </label>
        <div className="browse-card">
          {notes.map((note) => (
            <button
              type="button"
              className={'browse-row ' + styles.note}
              key={note.id}
              aria-current={selected?.id === note.id ? 'true' : undefined}
              onClick={() => setSelectedId(note.id)}
            >
              <span className="browse-icon">
                <FileText size={17} aria-hidden="true" />
              </span>
              <span className="browse-row-label">{note.title}</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          ))}
          {!notes.length && (
            <p className="browse-empty">
              {folder || tag || search || query ? 'No matching notes' : 'No notes yet'}
            </p>
          )}
        </div>
      </aside>
      <div className={styles.reader} aria-label="Document">
        {selected ? (
          <NoteDocument
            key={selected.id}
            record={selected}
            registry={registry}
            onBack={() => setSelectedId(null)}
            onMetadata={() => onOpen('JournalEntry', selected)}
            onTag={setTag}
          />
        ) : (
          <p className={styles.empty}>Select a document to read it.</p>
        )}
      </div>
    </section>
  );
}
