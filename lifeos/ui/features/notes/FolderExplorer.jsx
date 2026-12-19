import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderPlus,
  Lock,
  LockOpen,
  Search,
  SquarePen,
  Star,
  Trash2,
} from 'lucide-react';
import { NativeParameter } from '../record-editor/Parameters.jsx';
import { DeleteFolder } from './DeleteFolder.jsx';
import { FolderPrivacy, privacyActions } from './FolderPrivacy.jsx';
import { pathWithin } from '../../../domain/journal.mjs';
import { historyDateLabel } from '../../shared/lib/planning-dates.mjs';
import { useLocalDay } from '../../shared/lib/local-clock.mjs';
import { SearchMatch, SearchExcerpt } from '../workspace-search/SearchMatch.jsx';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import {
  blockedFolderMoves,
  folderParent,
  folderPath,
  matchesFolderSnapshot,
  planFolderMove,
  subtreeMembers,
} from './folder-tree.mjs';
import { DragButton, ExplorerDrag, FolderTarget } from './ExplorerDrag.jsx';
import styles from './NotesWorkspace.module.css';

export function FolderExplorer({
  tree,
  locks,
  scope,
  onPrivacyChange,
  visibleIds,
  folder,
  setFolder,
  selectedId,
  revealMatches,
  onChoose,
  onDeleteNote,
  diary,
  disabled,
  partial,
  registry,
  privacyBusy,
  allowUnlock,
  mutate,
  onNewNote,
  onArchive,
  search,
  filtersOpen,
  filtersActive,
  onToggleFilters,
  newNoteDisabled,
  emptyMessage,
}) {
  const today = useLocalDay();
  const [collapsed, setCollapsed] = useState(new Set());
  const [command, setCommand] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const dirtyIds = useSyncExternalStore(registry.subscribe, registry.getDirtyIds);
  const isDirty = registry.isDirty;
  const blocked = partial ? null : blockedFolderMoves(tree, isDirty);
  const pendingFolders = new Set();
  for (const node of tree.nodes.values()) {
    if (node.notes.some((note) => dirtyIds.has(note.id))) {
      for (let path = node.path; path; path = folderParent(path)) pendingFolders.add(path);
    }
  }
  const matches = new Set();
  if (revealMatches) {
    for (const node of tree.nodes.values()) {
      if (!node.notes.some((note) => visibleIds.has(note.id))) continue;
      for (let path = node.path; path && !matches.has(path); path = folderParent(path))
        matches.add(path);
    }
  }
  const paths = useMemo(() => [...tree.nodes.keys()].filter(Boolean).sort(), [tree]);
  const archivedLocks = locks.filter((lock) => lock.archived);
  const allCollapsed = paths.length > 0 && paths.every((path) => collapsed.has(path));
  function toggleAll() {
    if (!allCollapsed) setFolder('');
    setCollapsed(new Set(allCollapsed ? [] : paths));
  }
  function begin(type, target) {
    setCommand({ type, target });
    let initial = '';
    if (type === 'rename') initial = target.name;
    if (type === 'move') initial = target.data.folder || '';
    if (type === 'move-folder') initial = folderParent(target.path);
    setValue(initial);
    setError('');
  }
  function submit(event) {
    event.preventDefault();
    apply(command, value);
  }
  function apply(action, value) {
    if (disabled || !action) return;
    const { type, target } = action;
    if (type === 'move') {
      if (isDirty(target.id)) {
        setError('Save the document before moving it.');
        return;
      }
      if (value && !tree.nodes.has(value)) return;
      mutate('update', {
        id: target.id,
        expected_revision: target.revision,
        data: { folder: value || null },
      });
    } else {
      const moving = type === 'move-folder';
      let parent = target;
      if (type === 'rename') parent = folderParent(target.path);
      if (moving) parent = value;
      const path = folderPath(parent, moving ? target.name : value);
      if (!path || tree.nodes.has(path)) {
        setError('Enter an unused folder name.');
        return;
      }
      if (type === 'rename' || moving) {
        if (partial) return;
        if (moving && (!tree.nodes.has(value) || path.startsWith(target.path + '/'))) return;
        const members = planFolderMove(tree, target.path, path, isDirty);
        if (!members) {
          setError('Save all documents first. Check the destination and folder size.');
          return;
        }
        // Keep the exact member snapshot captured when the command opened.
        if (!matchesFolderSnapshot(subtreeMembers(target), members)) {
          setError('Folder contents changed. Reopen this command.');
          return;
        }
        mutate('move_note_folder', { source: target.path, destination: path, members });
      } else {
        mutate('create', { data: { folder: path } });
      }
    }
    setCommand(null);
  }
  function renderNode(node) {
    if (revealMatches && !matches.has(node.path)) return null;
    const open = !node.privacy?.locked && (revealMatches || !collapsed.has(node.path));
    function toggleFolder() {
      if (revealMatches) return;
      if (!open) setFolder(node.path);
      else if (pathWithin(folder, node.path)) setFolder(folderParent(node.path));
      setCollapsed((previous) => {
        const next = new Set(previous);
        if (open) next.add(node.path);
        else next.delete(node.path);
        return next;
      });
    }
    const remove = { label: 'Delete folder', disabled, onSelect: () => begin('delete', node.path) };
    const lock = node.privacy;
    const containsLock = locks.some((item) => pathWithin(item.path, node.path));
    const nested = locks.some((item) => pathWithin(node.path, item.path));
    const cannotMove = partial || blocked.has(node.path) || containsLock;
    const privacy = privacyActions(
      node,
      begin,
      pendingFolders.has(node.path) || (!lock && (nested || containsLock)),
    );
    const Icon = lock ? (lock.locked ? Lock : LockOpen) : Folder;
    return (
      <li key={node.path} data-folder-path={node.path}>
        <FolderTarget path={node.path} className={styles.treeRow} data-folder-row="">
          <button
            type="button"
            className={styles.treeToggle}
            aria-label={(open ? 'Collapse ' : 'Expand ') + node.path}
            aria-expanded={open}
            disabled={revealMatches || lock?.locked}
            onClick={toggleFolder}
          >
            {open ? (
              <ChevronDown size={16} aria-hidden="true" />
            ) : (
              <ChevronRight size={16} aria-hidden="true" />
            )}
          </button>
          <DragButton
            target={node}
            blocked={cannotMove || disabled || Boolean(command)}
            type="button"
            className={'browse-row ' + styles.treeFolder}
            aria-label={node.path}
            data-folder-open=""
            aria-expanded={open}
            aria-pressed={folder === node.path}
            disabled={revealMatches && !lock?.locked}
            onClick={() => {
              if (lock?.locked) {
                if (privacyBusy && !allowUnlock) return;
                begin('privacy', { action: 'unlock', node });
                return;
              }
              toggleFolder();
            }}
          >
            <span className="browse-icon">
              <Icon size={19} aria-hidden="true" />
            </span>
            <span className="browse-row-label">{node.name}</span>
          </DragButton>
          <ActionMenu
            label={'Folder options: ' + node.path}
            variant="system"
            disabled={disabled && !(lock && (!privacyBusy || (allowUnlock && lock.locked)))}
            actions={
              lock?.locked || (lock && disabled)
                ? [...privacy, remove]
                : [
                    pinAction(node.marker, node.path),
                    { label: 'New note', onSelect: () => onNewNote(node.path) },
                    { label: 'New folder', onSelect: () => begin('create', node.path) },
                    {
                      label: 'Keep folder when empty',
                      disabled: Boolean(node.marker),
                      onSelect: () => mutate('create', { data: { folder: node.path } }),
                    },
                    {
                      label: 'Rename folder',
                      disabled: cannotMove,
                      onSelect: () => begin('rename', node),
                    },
                    {
                      label: 'Move folder',
                      disabled: cannotMove,
                      onSelect: () => begin('move-folder', node),
                    },
                    remove,
                    ...privacy,
                  ]
            }
          />
        </FolderTarget>
        {open && (
          <ul className={styles.treeBranch}>
            {node.children.map(renderNode)}
            {node.notes.filter((note) => visibleIds.has(note.id)).map(renderNote)}
          </ul>
        )}
      </li>
    );
  }
  function pinAction(item, path) {
    return {
      icon: Star,
      label: item?.data.favorite ? 'Remove from Favorites' : 'Add to Favorites',
      disabled: item?.kind === 'JournalEntry' ? isDirty(item.id) : partial,
      onSelect: () =>
        item
          ? mutate(item.kind === 'NoteFolder' ? 'favorite_folder' : 'favorite_note', {
              id: item.id,
              expected_revision: item.revision,
              data: { favorite: !item.data.favorite },
            })
          : mutate('create', { data: { folder: path, favorite: true } }),
    };
  }
  function renderNote(note) {
    const date = diary ? historyDateLabel(note.data.date, today) : '';
    const context = [date, note.data.folder].filter(Boolean).join(' · ');
    return (
      <li key={note.id} className={styles.treeRow} data-note-id={note.id}>
        <DragButton
          target={note}
          blocked={disabled || isDirty(note.id) || Boolean(command)}
          type="button"
          data-note-open=""
          className="browse-row"
          aria-label={note.title}
          aria-description={context || undefined}
          aria-current={selectedId === note.id ? 'true' : undefined}
          onClick={() => onChoose(note)}
        >
          <span className="browse-icon">
            <FileText size={19} aria-hidden="true" />
          </span>
          <span className="browse-row-label">
            <span className={styles.noteCaption}>
              <span className={styles.noteName} title={note.title}>
                <SearchMatch text={note.title} query={search} />
              </span>
              {date && (
                <time className={styles.noteDate} dateTime={note.data.date} title={note.data.date}>
                  {date}
                </time>
              )}
            </span>
            <SearchExcerpt body={note.data.body} query={search} />
          </span>
        </DragButton>
        <ActionMenu
          label={'Note options: ' + note.title}
          variant="system"
          disabled={disabled}
          actions={[
            pinAction(note),
            {
              label: 'Move note',
              disabled: isDirty(note.id),
              onSelect: () => begin('move', note),
            },
            {
              label: 'Delete note',
              icon: Trash2,
              disabled: isDirty(note.id),
              onSelect: () => onDeleteNote(note),
            },
          ]}
        />
      </li>
    );
  }
  return (
    <div className={styles.explorerTree}>
      <ExplorerDrag
        onMove={(action, destination) => {
          const { target, type } = action;
          if (
            disabled ||
            command ||
            !tree.nodes.has(destination) ||
            tree.nodes.get(destination).privacy?.locked
          )
            return;
          if (type === 'move' && (target.data.folder || '') === destination) return;
          if (
            type === 'move-folder' &&
            (folderParent(target.path) === destination ||
              destination === target.path ||
              destination.startsWith(target.path + '/'))
          )
            return;
          setError('');
          apply(action, destination);
        }}
      >
        <div className={styles.treeScroll} data-note-tree-scroll="">
          {command?.type === 'delete' && (
            <DeleteFolder
              key={command.target}
              path={command.target}
              tree={tree}
              locks={locks}
              scope={scope}
              partial={partial}
              isDirty={isDirty}
              disabled={disabled}
              onPrivacyChange={onPrivacyChange}
              onCancel={() => setCommand(null)}
              onDelete={(args) => {
                mutate('archive_note_folder', args);
                setCommand(null);
              }}
            />
          )}
          {command?.type === 'privacy' && (
            <FolderPrivacy
              key={command.target.action + command.target.node.path}
              target={command.target}
              scope={scope}
              disabled={
                (privacyBusy && !(allowUnlock && command.target.action === 'unlock')) ||
                pendingFolders.has(command.target.node.path)
              }
              hasUnsavedChanges={() =>
                subtreeMembers(tree.nodes.get(command.target.node.path)).some((item) =>
                  isDirty(item.id),
                )
              }
              onCancel={() => setCommand(null)}
              onChange={(action, path) => {
                setCommand(null);
                onPrivacyChange(action, path);
              }}
            />
          )}
          {command && !['privacy', 'delete'].includes(command.type) && (
            <form
              aria-label="Folder change"
              className={styles.createForm}
              onSubmit={submit}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                  event.stopPropagation();
                  setCommand(null);
                }
              }}
            >
              <strong className={styles.commandTitle}>
                {command.type === 'create'
                  ? 'New folder'
                  : command.type === 'rename'
                    ? 'Rename folder'
                    : 'Move ' + (command.target.name || command.target.title)}
              </strong>
              {['move', 'move-folder'].includes(command.type) ? (
                <NativeParameter icon={Folder} label="Destination" value={value || 'All documents'}>
                  <select
                    autoFocus
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                  >
                    <option value="">All documents</option>
                    {paths
                      .filter((path) => !tree.nodes.get(path).privacy?.locked)
                      .filter(
                        (path) =>
                          command.type !== 'move-folder' ||
                          (path !== command.target.path &&
                            !path.startsWith(command.target.path + '/')),
                      )
                      .map((path) => (
                        <option key={path} value={path}>
                          {path}
                        </option>
                      ))}
                  </select>
                </NativeParameter>
              ) : (
                <label className="composer-title">
                  <span className="sr-only">Folder name</span>
                  <input
                    placeholder="Folder name"
                    autoFocus
                    required
                    maxLength={240}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <div className={styles.toolbar}>
                <button className="cancel" type="button" onClick={() => setCommand(null)}>
                  Cancel
                </button>
                <button className="add" type="submit" disabled={disabled}>
                  Apply
                </button>
              </div>
            </form>
          )}
          {partial && <small>Partial index. Folder rename and removal are unavailable.</small>}
          <ul className={styles.treeRoot}>
            {tree.root.children.map(renderNode)}
            {tree.root.notes.filter((note) => visibleIds.has(note.id)).map(renderNote)}
          </ul>
          {emptyMessage && <p className="browse-empty">{emptyMessage}</p>}
        </div>
      </ExplorerDrag>
      {!command && error && <p role="alert">{error}</p>}
      <footer className={styles.explorerFooter}>
        <div className={styles.explorerCommands} role="group" aria-label="File explorer commands">
          <button
            type="button"
            className="ghost-button"
            aria-label="New note"
            title="New note"
            disabled={newNoteDisabled}
            onClick={() => onNewNote(folder)}
          >
            <SquarePen size={21} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ghost-button"
            aria-label="New folder"
            title="New folder"
            disabled={disabled}
            onClick={() => begin('create', folder)}
          >
            <FolderPlus size={21} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ghost-button"
            aria-label="Explorer filters"
            title="Search, filter and sort"
            aria-expanded={filtersOpen}
            data-active={filtersActive}
            onClick={onToggleFilters}
          >
            <Search size={21} aria-hidden="true" />
          </button>
          {filtersOpen && archivedLocks.length > 0 && (
            <ActionMenu
              label="Archive options"
              variant="system"
              actions={[
                { label: 'Open Archive', onSelect: onArchive },
                ...archivedLocks.flatMap((privacy) => {
                  const node = { path: privacy.path, name: privacy.path, privacy };
                  return privacyActions(
                    node,
                    begin,
                    privacyBusy && !(allowUnlock && privacy.locked),
                  ).map((action) => ({ ...action, label: action.label + ' · ' + privacy.path }));
                }),
              ]}
            />
          )}
          <button
            type="button"
            className="ghost-button"
            aria-label={allCollapsed ? 'Expand all folders' : 'Collapse all folders'}
            title={allCollapsed ? 'Expand all folders' : 'Collapse all folders'}
            disabled={!paths.length || revealMatches}
            onClick={toggleAll}
          >
            {allCollapsed ? (
              <ChevronsUpDown size={21} aria-hidden="true" />
            ) : (
              <ChevronsDownUp size={21} aria-hidden="true" />
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}
