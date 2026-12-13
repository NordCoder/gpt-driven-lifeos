import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronRight, FileText, Folder, Plus, Search } from 'lucide-react';
import { journalIndex } from '../../../domain/journal.mjs';
import { NoteDocument } from './NoteDocument.jsx';
import { NewNoteForm } from './NewNoteForm.jsx';
import { resolveNoteLink, suggestNoteLinks } from './note-links.mjs';
import styles from './NotesWorkspace.module.css';

export function NotesWorkspace({
  owner,
  registry,
  creation,
  scope,
  areaId,
  records,
  query = '',
  onOpen,
}) {
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [linkError, setLinkError] = useState('');
  const wiki = {
    suggest: (query) => suggestNoteLinks(records, query),
    resolve: (target) => {
      const note = resolveNoteLink(records, target);
      return note ? { target: note.id, label: note.title, status: 'resolved' } : null;
    },
    open: (target) => {
      const note = resolveNoteLink(records, target);
      if (!note) {
        setLinkError('Note not found in this space, or its title is ambiguous.');
        return;
      }
      setLinkError('');
      setSelectedId(note.id);
    },
  };
  const creationState = useSyncExternalStore(creation.subscribe, creation.getSnapshot);
  const ownPending =
    creationState.scope === scope && ['saving', 'unknown'].includes(creationState.phase);
  const newDocument = creating || ownPending;
  useEffect(() => {
    if (creationState.phase !== 'created' || creationState.scope !== scope) return;
    const id = creationState.record.id;
    if (!records.some((record) => record.id === id)) return;
    setCreating(false);
    setSelectedId(id);
    creation.reset();
  }, [creationState, scope, records, creation]);
  const { notes, folders, tags } = journalIndex(records, folder, tag, search || query);
  const selected = records.find((note) => note.id === selectedId);
  const chooseFolder = (path) => {
    setFolder(path);
    setSelectedId(null);
  };
  if (!owner) return <p>Note space unavailable</p>;
  return (
    <section
      className={styles.workspace + (selected || newDocument ? ' ' + styles.selected : '')}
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
            disabled={
              Boolean(owner.archived_at) || ['saving', 'unknown'].includes(creationState.phase)
            }
            onClick={() => {
              creation.reset();
              setSelectedId(null);
              setCreating(true);
            }}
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
              onClick={() => {
                if (ownPending) return;
                setCreating(false);
                setSelectedId(note.id);
              }}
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
        {linkError && <p role="alert">{linkError}</p>}
        {newDocument ? (
          <NewNoteForm
            creation={creation}
            scope={scope}
            owner={owner}
            areaId={areaId}
            folder={folder}
            tag={tag}
            onCancel={() => {
              creation.reset();
              setCreating(false);
            }}
          />
        ) : selected ? (
          <NoteDocument
            key={selected.id}
            record={selected}
            registry={registry}
            onBack={() => setSelectedId(null)}
            onMetadata={() => onOpen('JournalEntry', selected)}
            onTag={setTag}
            wiki={wiki}
          />
        ) : (
          <p className={styles.empty}>Select a document to read it.</p>
        )}
      </div>
    </section>
  );
}
