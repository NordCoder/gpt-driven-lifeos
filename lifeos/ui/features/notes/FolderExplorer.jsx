import React, { useId, useState } from 'react';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Search,
  SquarePen,
} from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import {
  emptyFolder,
  folderParent,
  folderPath,
  planFolderMove,
  subtreeMembers,
} from './folder-tree.mjs';
import { MAX_FOLDER_MOVE_RECORDS } from '../../../domain/journal.mjs';
import styles from './NotesWorkspace.module.css';

export function FolderExplorer({
  tree,
  visibleIds,
  folder,
  setFolder,
  selectedId,
  revealMatches,
  onChoose,
  diary,
  disabled,
  partial,
  isDirty,
  mutate,
  onNewNote,
  title,
  noteCount,
  folderCount,
  filtersOpen,
  filtersActive,
  onToggleFilters,
  newNoteDisabled,
  emptyMessage,
}) {
  const [collapsed, setCollapsed] = useState(new Set());
  const [command, setCommand] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const fieldLabel = useId();
  const paths = [...tree.nodes.keys()].filter(Boolean).sort();
  const allCollapsed = paths.length > 0 && paths.every((path) => collapsed.has(path));
  function toggleAll() {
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
    if (disabled || !command) return;
    const { type, target } = command;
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
        const initial = subtreeMembers(target);
        if (
          initial.length !== members.length ||
          initial.some(
            (record) =>
              !members.some(
                (member) =>
                  member.id === record.id &&
                  member.expected_revision === record.revision &&
                  member.folder === record.data.folder,
              ),
          )
        ) {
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
    const open = revealMatches || !collapsed.has(node.path);
    const leaf = emptyFolder(node);
    const members = subtreeMembers(node);
    const cannotMove =
      partial ||
      members.length > MAX_FOLDER_MOVE_RECORDS ||
      members.some((record) => isDirty(record.id));
    return (
      <li key={node.path} data-folder-path={node.path}>
        <div className={styles.treeRow} data-folder-row="">
          <button
            type="button"
            className={styles.treeToggle}
            aria-label={(open ? 'Collapse ' : 'Expand ') + node.path}
            aria-expanded={open}
            disabled={revealMatches}
            onClick={() =>
              setCollapsed((previous) => {
                const next = new Set(previous);
                if (open) next.add(node.path);
                else next.delete(node.path);
                return next;
              })
            }
          >
            {open ? (
              <ChevronDown size={16} aria-hidden="true" />
            ) : (
              <ChevronRight size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className={'browse-row ' + styles.treeFolder}
            aria-label={node.path}
            aria-pressed={folder === node.path}
            onClick={() => {
              setFolder(node.path);
              setCollapsed((previous) => {
                const next = new Set(previous);
                next.delete(node.path);
                return next;
              });
            }}
          >
            <span className="browse-row-label">{node.name}</span>
          </button>
          <ActionMenu
            label={'Folder options: ' + node.path}
            variant="system"
            disabled={disabled}
            actions={[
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
              {
                label: 'Delete empty folder',
                disabled: partial || !leaf,
                onSelect: () => {
                  if (!window.confirm('Archive this empty folder?')) return;
                  mutate('archive', {
                    id: node.marker.id,
                    expected_revision: node.marker.revision,
                  });
                  if (folder === node.path) setFolder('');
                },
              },
            ]}
          />
        </div>
        {open && (
          <ul className={styles.treeBranch}>
            {node.children.map(renderNode)}
            {node.notes.filter((note) => visibleIds.has(note.id)).map(renderNote)}
          </ul>
        )}
      </li>
    );
  }
  function renderNote(note) {
    return (
      <li key={note.id} className={styles.treeRow} data-note-id={note.id}>
        <button
          type="button"
          data-note-open=""
          className={'browse-row ' + styles.note}
          aria-label={note.title}
          aria-current={selectedId === note.id ? 'true' : undefined}
          onClick={() => onChoose(note)}
        >
          <span className={styles.fileIndent} aria-hidden="true" />
          <span className="browse-row-label">{note.title}</span>
          {diary && <small className={styles.noteDate}>{note.data.date}</small>}
        </button>
        <ActionMenu
          label={'Note options: ' + note.title}
          variant="system"
          disabled={disabled}
          actions={[
            {
              label: 'Move note',
              disabled: isDirty(note.id),
              onSelect: () => begin('move', note),
            },
          ]}
        />
      </li>
    );
  }
  return (
    <div className={styles.explorerTree}>
      <div className={styles.treeScroll} data-note-tree-scroll="">
        {command && (
          <form aria-label="Folder change" className={styles.createForm} onSubmit={submit}>
            {['move', 'move-folder'].includes(command.type) ? (
              <label>
                <span id={fieldLabel}>Destination</span>
                <select
                  aria-labelledby={fieldLabel}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                >
                  <option value="">All documents</option>
                  {paths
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
              </label>
            ) : (
              <label>
                <span id={fieldLabel}>Folder name</span>
                <input
                  aria-labelledby={fieldLabel}
                  required
                  maxLength={240}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <div className={styles.toolbar}>
              <button type="button" onClick={() => setCommand(null)}>
                Cancel
              </button>
              <button type="submit" disabled={disabled}>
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
      <footer className={styles.explorerFooter}>
        <div className={styles.explorerCommands} role="group" aria-label="File explorer commands">
          <button
            type="button"
            className="ghost-button"
            aria-label={diary ? 'New journal entry' : 'New note'}
            title={diary ? 'New journal entry' : 'New note'}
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
        <button
          type="button"
          className={styles.vaultLocation}
          aria-label="All documents"
          aria-pressed={!folder}
          onClick={() => setFolder('')}
        >
          <Folder size={20} aria-hidden="true" />
          <span>{folder || 'File explorer'}</span>
        </button>
        <div className={styles.vaultSummary}>
          <strong>{title}</strong>
          <small>
            {partial ? 'At least ' : ''}
            {noteCount} {noteCount === 1 ? 'file' : 'files'}, {folderCount}{' '}
            {folderCount === 1 ? 'folder' : 'folders'}
          </small>
        </div>
      </footer>
    </div>
  );
}
