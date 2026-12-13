import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ChevronRight, FileText, Folder, PanelLeft, Plus, Search } from 'lucide-react';
import { journalIndex } from '../../../domain/journal.mjs';
import { NoteDocument } from './NoteDocument.jsx';
import { NewNoteForm } from './NewNoteForm.jsx';
import { useWikiNavigation } from './useWikiNavigation.mjs';
import { documentRouteFor } from './notes-routes.mjs';
import styles from './NotesWorkspace.module.css';

function useNarrowWorkspace() {
  const [narrow, setNarrow] = useState(
    () => window.matchMedia?.('(max-width: 760px)').matches ?? false,
  );
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 760px)');
    if (!media) return;
    const update = () => setNarrow(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, []);
  return narrow;
}

export function NotesWorkspace({
  owner,
  registry,
  creation,
  scope,
  documentId,
  areaId,
  records,
  query = '',
  onEdit,
  onNavigate,
  onExit,
  onSearch,
  attachments,
}) {
  const diary = scope === 'journal';
  const narrow = useNarrowWorkspace();
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(documentId);
  const [creating, setCreating] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = useRef(null);
  const creationState = useSyncExternalStore(creation.subscribe, creation.getSnapshot);
  const ownPending =
    creationState.scope === scope && ['saving', 'unknown'].includes(creationState.phase);
  const newDocument = creating || ownPending;
  const selected = records.find((note) => note.id === selectedId);
  const hasDocument = Boolean(selected || newDocument);
  const explorerOpen = !hasDocument || (narrow ? mobileOpen : desktopOpen);
  const drawerOpen = narrow && hasDocument && explorerOpen;
  function chooseNote(note) {
    if (ownPending) return;
    setCreating(false);
    setMobileOpen(false);
    if ((diary || documentId) && note.id !== documentId) onNavigate(documentRouteFor(note));
    else setSelectedId(note.id);
  }
  const { wiki, linkError } = useWikiNavigation({
    records,
    onNavigate,
    onLocal: documentId ? undefined : chooseNote,
  });
  useEffect(() => {
    if (creationState.phase !== 'created' || creationState.scope !== scope) return;
    const id = creationState.record.id;
    if (!records.some((record) => record.id === id)) return;
    setCreating(false);
    setMobileOpen(false);
    creation.reset();
    if (diary || documentId) onNavigate(documentRouteFor(creationState.record));
    else setSelectedId(id);
  }, [creationState, scope, records, creation, diary, documentId, onNavigate]);
  useEffect(() => {
    if (!drawerOpen) return;
    const escape = (event) => {
      if (event.key !== 'Escape' || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setMobileOpen(false);
      toggle.current?.focus();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [drawerOpen]);
  const { notes, folders, tags } = journalIndex(records, folder, tag, search || query);
  const title = diary ? 'Journal' : owner?.title || 'Notes';
  const backToList = () => {
    setMobileOpen(false);
    setDesktopOpen(true);
    if (documentId) onNavigate(scope);
    else setSelectedId(null);
  };
  if (!diary && !owner)
    return (
      <>
        <button type="button" className="ghost-button" onClick={onExit}>
          Exit notes
        </button>
        <p>Note space unavailable</p>
      </>
    );
  return (
    <section
      className={styles.workspace + (diary ? ' journal-list' : '')}
      data-notes-workspace=""
      data-note-space={scope}
      data-explorer-open={explorerOpen}
      data-document-open={hasDocument}
      data-drawer-open={drawerOpen}
    >
      <header className={styles.workspaceHeader}>
        <button
          type="button"
          className="ghost-button"
          aria-label="Exit notes"
          title="Return to LifeOS"
          onClick={onExit}
        >
          <ArrowLeft size={19} aria-hidden="true" />
        </button>
        <button
          ref={toggle}
          type="button"
          className="ghost-button"
          aria-label="Toggle file explorer"
          aria-expanded={explorerOpen}
          aria-controls="notes-file-explorer"
          disabled={!hasDocument}
          onClick={() => {
            if (narrow) setMobileOpen((value) => !value);
            else setDesktopOpen((value) => !value);
          }}
        >
          <PanelLeft size={20} aria-hidden="true" />
        </button>
        <div className={styles.owner}>
          <strong>{title}</strong>
          <small>{owner?.archived_at ? 'Archived workspace' : 'Notes'}</small>
        </div>
        <button
          type="button"
          className="ghost-button"
          aria-label="Search workspace"
          onClick={onSearch}
        >
          <Search size={19} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.workspaceBody}>
        <aside
          id="notes-file-explorer"
          className={styles.list}
          aria-label="Documents"
          hidden={!explorerOpen}
        >
          <div className={styles.heading}>
            <strong>Documents</strong>
            <button
              type="button"
              className="ghost-button"
              aria-label={diary ? 'New journal entry' : 'New note'}
              disabled={
                Boolean(owner?.archived_at) || ['saving', 'unknown'].includes(creationState.phase)
              }
              onClick={() => {
                creation.reset();
                setCreating(true);
                setMobileOpen(false);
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
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className={styles.folders} aria-label="Note folders">
            <button type="button" aria-pressed={!folder} onClick={() => setFolder('')}>
              <Folder size={16} aria-hidden="true" /> All documents
            </button>
            {folders.map((path) => (
              <button
                key={path}
                type="button"
                aria-pressed={folder === path}
                title={path}
                aria-label={path}
                onClick={() => setFolder(path)}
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
          </label>
          <div className={styles.documentList}>
            {notes.map((note) => (
              <button
                type="button"
                className={'browse-row ' + styles.note}
                key={note.id}
                aria-label={note.title}
                aria-current={selected?.id === note.id ? 'true' : undefined}
                onClick={() => chooseNote(note)}
              >
                <span className="browse-icon">
                  <FileText size={17} aria-hidden="true" />
                </span>
                <span className="browse-row-label">
                  {note.title}
                  {diary && <small>{note.data.date}</small>}
                </span>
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
        {drawerOpen && (
          <button
            className={styles.drawerBackdrop}
            type="button"
            aria-label="Close file explorer"
            onClick={() => {
              setMobileOpen(false);
              toggle.current?.focus();
            }}
          />
        )}
        <div
          className={styles.reader}
          aria-label="Document"
          hidden={narrow && !hasDocument}
          inert={drawerOpen}
        >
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
              onBack={backToList}
              onMetadata={() => onEdit(selected)}
              onTag={(label) => {
                setTag(label);
                setMobileOpen(true);
                setDesktopOpen(true);
              }}
              wiki={wiki}
              attachments={attachments}
            />
          ) : (
            <p className={styles.empty}>Select a document to read it.</p>
          )}
        </div>
      </div>
    </section>
  );
}
