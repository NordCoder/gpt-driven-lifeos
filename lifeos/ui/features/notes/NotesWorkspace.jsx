import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { api, LifeOSApiError } from '../../shared/api/client.mjs';
import { MarkdownPreview } from '../record-editor/JournalBody.jsx';
import { readDocument, retainConfirmedBody } from './read-document.mjs';
import { useNarrowScreen } from '../../shared/ui/useNarrowScreen.mjs';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { ArrowLeft, PanelLeft, Search, X } from 'lucide-react';
import { useReadingPlaces } from './useReadingPlace.mjs';
import { pathWithin, prepareJournal } from '../../../domain/journal.mjs';
import { attachmentPending } from '../attachments/Attachments.jsx';
import { NoteDocument } from './NoteDocument.jsx';
import { NewNoteForm } from './NewNoteForm.jsx';
import { useWikiNavigation } from './useWikiNavigation.mjs';
import { documentRouteFor, noteSpaceRoute } from './notes-routes.mjs';
import { buildFolderTree } from './folder-tree.mjs';
import { FolderExplorer } from './FolderExplorer.jsx';
import { useExplorerPan } from './useExplorerPan.mjs';
import { useNotesViewport } from './useNotesViewport.mjs';
import { noteMutationPending } from './note-mutation-outcome.mjs';
import styles from './NotesWorkspace.module.css';

function ExitNotes({ onExit }) {
  return (
    <button
      type="button"
      className={'ghost-button ' + styles.exitNotes}
      aria-label="Exit notes"
      title="Return to LifeOS"
      onClick={onExit}
    >
      <ArrowLeft size={21} aria-hidden="true" />
    </button>
  );
}

function OpeningDocument({ title, text }) {
  return (
    <div className={styles.document} data-note-preview="" aria-busy="true">
      <div className={styles.documentContent}>
        <div className={styles.previewTitle}>
          <h2 className={styles.documentTitle}>{title}</h2>
          <Spinner label="Opening document" />
        </div>
        {text && (
          <div className={styles.markdown + ' ' + styles.previewBody} inert>
            <MarkdownPreview source={text} />
          </div>
        )}
      </div>
    </div>
  );
}

export function NotesFeedback({ onExit, preview, children }) {
  const narrow = useNarrowScreen();
  return (
    <section className={styles.workspace} data-document-selected={Boolean(preview)}>
      <header className={styles.workspaceHeader + ' glass-header'}>
        <ExitNotes onExit={onExit} />
        <h1 className={styles.spaceTitle + ' glass-caption'}>Notes</h1>
        {!children && !preview && <Spinner label="Loading notes" />}
      </header>
      {preview && !children && (
        <div className={styles.workspaceBody}>
          <div className={'browse-list ' + styles.list} aria-hidden="true" hidden={narrow} />
          <div className={styles.reader} aria-label="Document">
            <OpeningDocument title={preview.record.title} text={preview.text} />
          </div>
        </div>
      )}
      {children}
    </section>
  );
}

const emptyLocks = [];

export function NotesWorkspace({
  owner,
  registry,
  creation,
  folderMutations,
  refreshing,
  folders = [],
  locks: snapshotLocks = emptyLocks,
  onPrivacyChange,
  partial = false,
  scope,
  documentId,
  opening = false,
  preview,
  onRefresh,
  initialFolderId,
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
  const narrow = useNarrowScreen();
  const [folder, setFolder] = useState(
    () => folders.find((item) => item.id === initialFolderId)?.data.folder || '',
  );
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(diary ? 'date' : 'name');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = useRef(null);
  const root = useRef(null);
  const reader = useRef(null);
  const [documentControls, setDocumentControls] = useState(null);
  useNotesViewport(root);
  const creationState = useSyncExternalStore(creation.subscribe, creation.getSnapshot);
  const ownPending =
    creationState.scope === scope && ['saving', 'unknown'].includes(creationState.phase);
  const pendingProtection =
    ownPending &&
    snapshotLocks.find((lock) => pathWithin(creationState.args.data.folder, lock.path));
  useLayoutEffect(() => {
    if (pendingProtection && !creationState.privateNote) creation.invalidateAccess();
  }, [creation, creationState.privateNote, pendingProtection]);
  const newDocument = !pendingProtection?.locked && (creating || ownPending);
  const selected = records.find((note) => note.id === (documentId || selectedId));
  const [detail, setDetail] = useState(null);
  const recoveredSelection = useRef(null);
  const omitted = !opening && selected?.body_omitted ? selected : null;
  // Linked spaces keep large selections outside the index.
  const full = useMemo(() => {
    if (!omitted) return selected;
    if (detail?.source === omitted) return detail.record ?? null;
    return retainConfirmedBody(omitted, detail?.record);
  }, [selected, omitted, detail]);
  useEffect(() => {
    if (!omitted || full || recoveredSelection.current !== omitted.id)
      recoveredSelection.current = null;
    if (!omitted) {
      setDetail(null);
      return;
    }
    if (full) return;
    let active = true;
    api('get', { id: omitted.id, note_window: true })
      .then(async (result) => {
        if (!active) return;
        const { record } = result;
        if (
          record.id !== omitted.id ||
          record.kind !== 'JournalEntry' ||
          record.archived_at ||
          !Number.isSafeInteger(record.revision) ||
          record.revision < omitted.revision ||
          noteSpaceRoute(record) !== scope
        )
          throw new LifeOSApiError('NOTE_UNAVAILABLE');
        if (record.revision !== omitted.revision) throw new LifeOSApiError('STALE_CURSOR');
        const complete = await readDocument(result, {
          isCurrent: () => active,
          onPreview: (record, text) => setDetail({ source: omitted, preview: { record, text } }),
        });
        if (active) setDetail({ source: omitted, record: complete });
      })
      .catch((error) => {
        if (!active) return;
        setDetail({ source: omitted, error: true });
        // The explorer supplies the revision for folder actions and favorites.
        // Refresh it once before reopening, never attach new text to an old row.
        if (error.code === 'STALE_CURSOR' && recoveredSelection.current !== omitted.id) {
          recoveredSelection.current = omitted.id;
          void onRefresh({ background: true });
        }
      });
    return () => {
      active = false;
    };
  }, [omitted, scope, full, onRefresh]);
  const pending = opening ? preview : detail?.source === omitted ? detail.preview : null;
  useLayoutEffect(() => {
    setMobileOpen(false);
    setCreating(false);
    setSelectedId(null);
  }, [documentId]);
  useLayoutEffect(() => {
    if (reader.current) reader.current.scrollTop = 0;
  }, [selected?.id, newDocument]);
  const hasDocument = Boolean(selected || newDocument);
  const explorerOpen = !hasDocument || (narrow ? mobileOpen : desktopOpen);
  const drawerOpen = narrow && hasDocument && explorerOpen;
  const swipe = useExplorerPan(root, {
    enabled: narrow && Boolean(selected) && !newDocument,
    open: drawerOpen,
    onOpen: setMobileOpen,
    identity: selected?.id,
  });
  function chooseNote(note) {
    if (ownPending) return;
    setCreating(false);
    setMobileOpen(false);
    // Keep filters applied but remove their editable fields from the reading
    // surface when navigating into a document.
    setFiltersOpen(false);
    if ((diary || documentId) && note.id !== documentId) onNavigate(documentRouteFor(note));
    else setSelectedId(note.id);
  }
  const { wiki, linkError, dismissLinkError } = useWikiNavigation({
    sourceId: newDocument ? null : documentId || selectedId,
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
  const { tags, filter } = useMemo(() => prepareJournal(records), [records]);
  // The selected folder is a creation destination, never a filter on sibling branches.
  const notes = useMemo(() => filter('', tag, search || query), [filter, tag, search, query]);
  const tree = useMemo(
    () => buildFolderTree(records, folders, sort, snapshotLocks, partial),
    [records, folders, sort, snapshotLocks, partial],
  );
  const { locks } = tree;
  const places = useReadingPlaces(records, locks);
  const privateNote = selected && locks.some((lock) => pathWithin(selected.data.folder, lock.path));
  const visiblePreview =
    pending &&
    pending.record.id === selected?.id &&
    noteSpaceRoute(pending.record) === scope &&
    !locks.some((lock) => lock.locked && pathWithin(pending.record.data.folder, lock.path))
      ? pending
      : null;
  useEffect(() => {
    if (folder && (!tree.nodes.has(folder) || tree.nodes.get(folder).privacy?.locked))
      setFolder('');
  }, [folder, tree]);
  const visibleIds = useMemo(() => new Set(notes.map((note) => note.id)), [notes]);
  const folderState = useSyncExternalStore(folderMutations.subscribe, folderMutations.getSnapshot);
  const folderPending = noteMutationPending(folderState);
  const deletingSelected =
    folderPending &&
    ((folderState.operation === 'archive_note_folder' &&
      folderState.args.members.some((member) => member.id === selected?.id)) ||
      (folderState.operation === 'archive_note' && folderState.args.id === selected?.id));
  const creationBlocked = folderPending || noteMutationPending(creationState);
  const mutationsBlocked = Boolean(owner?.archived_at) || creationBlocked || newDocument;
  function deleteNote(note) {
    if (mutationsBlocked || registry.isDirty(note.id)) return;
    if (attachmentPending(note.id)) {
      window.alert('Finish the attachment change before deleting this note.');
      return;
    }
    if (!window.confirm('Delete “' + note.title + '”? You can restore this note from Archive.'))
      return;
    const protectedNote = locks.some((lock) => pathWithin(note.data.folder, lock.path));
    void folderMutations.start(
      scope,
      'archive_note',
      { id: note.id, expected_revision: note.revision },
      protectedNote,
    );
  }
  function newNote(path = folder) {
    if (creationBlocked || owner?.archived_at) return;
    creation.reset();
    setFolder(path);
    setCreating(true);
    setMobileOpen(false);
  }
  const title = diary ? 'Notes' : owner?.title || 'Notes';
  const backToList = () => {
    setMobileOpen(false);
    setDesktopOpen(true);
    if (documentId) onNavigate(scope);
    else setSelectedId(null);
  };
  const exitButton = <ExitNotes onExit={onExit} />;
  const busy =
    folderState.phase === 'saving' ||
    refreshing ||
    (!ownPending && creationState.phase === 'saving');
  const progress = busy && (
    <Spinner
      label={
        folderState.phase === 'saving'
          ? folderState.operation === 'archive_note'
            ? 'Deleting note'
            : 'Saving folder change'
          : 'Loading notes'
      }
    />
  );
  if (!diary && !owner)
    return (
      <NotesFeedback onExit={onExit}>
        <p>Note space unavailable</p>
      </NotesFeedback>
    );
  return (
    <section
      ref={root}
      {...swipe}
      className={styles.workspace + (diary ? ' journal-list' : '')}
      data-notes-workspace=""
      data-note-space={scope}
      data-explorer-open={explorerOpen}
      data-document-open={hasDocument}
      data-document-selected={Boolean(selected && !newDocument)}
      data-drawer-open={drawerOpen}
    >
      <header
        className={styles.workspaceHeader + ' glass-header'}
        data-has-document={Boolean(selected && !newDocument)}
      >
        {!drawerOpen && exitButton}
        <button
          ref={toggle}
          type="button"
          className={'ghost-button ' + styles.explorerToggle}
          aria-label="Toggle file explorer"
          aria-expanded={explorerOpen}
          aria-controls="notes-file-explorer"
          hidden={!hasDocument}
          disabled={!hasDocument}
          onClick={() => {
            if (narrow) {
              if (!mobileOpen && root.current?.contains(document.activeElement))
                document.activeElement.blur();
              setMobileOpen((value) => !value);
            } else setDesktopOpen((value) => !value);
          }}
        >
          <PanelLeft size={23} aria-hidden="true" />
        </button>
        <div className={styles.owner + ' glass-caption'}>
          <h1 className={styles.spaceTitle} title={title}>
            {title}
          </h1>
          {owner?.archived_at && <small>Archived workspace</small>}
        </div>
        <div className={styles.headerActions}>
          {(!selected || newDocument) && (
            <button
              type="button"
              className="ghost-button"
              aria-label="Search workspace"
              onClick={onSearch}
            >
              <Search size={19} aria-hidden="true" />
            </button>
          )}
          <div className={styles.documentControls} ref={setDocumentControls} />
          {!drawerOpen && progress}
        </div>
      </header>
      <div className={styles.workspaceBody}>
        <aside
          id="notes-file-explorer"
          className={'browse-list ' + styles.list}
          aria-label="Documents"
          hidden={!explorerOpen}
        >
          {narrow && hasDocument && (
            <div className={styles.drawerHeading}>
              {exitButton}
              <strong className={styles.spaceTitle} title={title}>
                {title}
              </strong>
              {drawerOpen && progress}
            </div>
          )}
          {search && records.some((record) => record.body_omitted) && (
            <small className={styles.empty}>
              Long documents are matched by title and metadata.
            </small>
          )}
          {pendingProtection?.locked && (
            <p role="status" className={styles.empty}>
              Unlock {pendingProtection.path} to resume note creation.
            </p>
          )}
          {filtersOpen && (
            <div
              className={styles.explorerFilters}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                  event.stopPropagation();
                  setFiltersOpen(false);
                  root.current?.querySelector('[aria-label="Explorer filters"]')?.focus();
                }
              }}
            >
              <div className={styles.search}>
                <Search size={16} aria-hidden="true" />
                <input
                  autoFocus
                  aria-label="Search notes"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  placeholder="Find in notes…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button
                  type="button"
                  className="ghost-button"
                  aria-label="Clear filters"
                  title="Clear filters"
                  onClick={(event) => {
                    setSearch('');
                    setTag('');
                    event.currentTarget.parentElement.querySelector('input').focus();
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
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
              <label className={styles.tag}>
                Sort
                <select
                  aria-label="Sort notes"
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                >
                  <option value="name">Name</option>
                  <option value="date">Date</option>
                  <option value="updated">Recently updated</option>
                </select>
              </label>
            </div>
          )}
          <FolderExplorer
            tree={tree}
            locks={locks}
            scope={scope}
            onPrivacyChange={(action, path) => {
              const close =
                action === 'check' ||
                (['lock', 'set', 'change'].includes(action) &&
                  pathWithin(selected?.data.folder, path));
              if (close) setSelectedId(null);
              onPrivacyChange(close && documentId ? scope : null, action === 'unlock');
            }}
            visibleIds={visibleIds}
            folder={folder}
            setFolder={setFolder}
            selectedId={selected?.id}
            revealMatches={Boolean(search || query || tag)}
            onChoose={chooseNote}
            onDeleteNote={deleteNote}
            diary={diary}
            disabled={mutationsBlocked}
            partial={partial}
            registry={registry}
            privacyBusy={creationBlocked || newDocument}
            allowUnlock={folderState.phase === 'unknown' || Boolean(pendingProtection?.locked)}
            onArchive={() => onNavigate('archive')}
            mutate={(operation, args) => {
              const paths = [args.source, args.destination, args.data?.folder];
              const isPrivate =
                operation.startsWith('favorite_') ||
                locks.some((lock) =>
                  paths.some(
                    (path) => pathWithin(path, lock.path) || (path && pathWithin(lock.path, path)),
                  ),
                );
              void folderMutations.start(scope, operation, args, isPrivate);
            }}
            onNewNote={newNote}
            search={search || query}
            filtersOpen={filtersOpen}
            filtersActive={Boolean(search || tag || query)}
            onToggleFilters={() => setFiltersOpen((value) => !value)}
            newNoteDisabled={Boolean(owner?.archived_at) || creationBlocked}
            emptyMessage={
              notes.length || (locks.some((lock) => !lock.archived) && !search && !query && !tag)
                ? null
                : tag || search || query
                  ? 'No matching notes'
                  : 'No notes yet'
            }
          />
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
          ref={reader}
          className={styles.reader}
          aria-label="Document"
          hidden={narrow && !hasDocument}
          inert={drawerOpen || deletingSelected}
        >
          {linkError && !drawerOpen && (
            <div className={'notice ' + styles.linkNotice} role="alert">
              <span>{linkError}</span>
              <button type="button" aria-label="Dismiss link error" onClick={dismissLinkError}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          {newDocument ? (
            <NewNoteForm
              creation={creation}
              locks={locks}
              blocked={folderPending || Boolean(owner?.archived_at)}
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
          ) : opening || (omitted && !full) ? (
            !opening && detail?.source === omitted && detail.error && !refreshing ? (
              <div className={styles.loadingDocument}>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => void onRefresh({ background: true })}
                >
                  Retry opening note
                </button>
              </div>
            ) : (
              <OpeningDocument
                title={visiblePreview?.record.title || selected?.title}
                text={visiblePreview?.text}
              />
            )
          ) : selected ? (
            <NoteDocument
              key={selected.id}
              record={full}
              privateNote={privateNote}
              places={privateNote ? null : places}
              reader={reader}
              registry={registry}
              onBack={backToList}
              onMetadata={() => onEdit(full)}
              onFavorite={
                mutationsBlocked
                  ? null
                  : () =>
                      void folderMutations.start(
                        scope,
                        'favorite_note',
                        {
                          id: selected.id,
                          expected_revision: selected.revision,
                          data: { favorite: !selected.data.favorite },
                        },
                        true,
                      )
              }
              onDelete={mutationsBlocked ? null : () => deleteNote(selected)}
              wiki={wiki}
              attachments={attachments}
              controlsHost={documentControls}
              controlsBlocked={drawerOpen || deletingSelected}
              onSearch={onSearch}
            />
          ) : (
            <p className={styles.empty}>Select a document to read it.</p>
          )}
        </div>
      </div>
    </section>
  );
}
