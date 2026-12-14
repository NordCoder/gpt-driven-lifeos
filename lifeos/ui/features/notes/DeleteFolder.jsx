import React, { useState } from 'react';
import { MAX_FOLDER_MOVE_RECORDS, pathWithin } from '../../../domain/journal.mjs';
import { folderMembers, matchesFolderSnapshot, subtreeMembers } from './folder-tree.mjs';
import { FolderPrivacy } from './FolderPrivacy.jsx';
import styles from './NotesWorkspace.module.css';

export function DeleteFolder({ path, tree, locks, scope, onPrivacyChange, ...props }) {
  const relevant = locks.filter(
    (lock) => pathWithin(lock.path, path) || pathWithin(path, lock.path),
  );
  const locked = relevant.find((lock) => lock.locked);
  if (locked)
    return (
      <FolderPrivacy
        key={locked.path}
        target={{
          action: 'unlock',
          node: { name: locked.path, path: locked.path, privacy: locked },
        }}
        scope={scope}
        disabled={props.disabled}
        hasUnsavedChanges={() => false}
        onCancel={props.onCancel}
        onChange={onPrivacyChange}
        hint="Unlock to review the contents before deleting. Nothing will be deleted yet."
      />
    );
  return (
    <ConfirmDelete
      {...props}
      node={tree.nodes.get(path)}
      path={path}
      protectedFolder={relevant.length > 0}
    />
  );
}

function ConfirmDelete({
  node,
  path,
  protectedFolder,
  disabled,
  partial,
  isDirty,
  onCancel,
  onDelete,
}) {
  const records = subtreeMembers(node);
  const [members] = useState(() => folderMembers(records));
  const notes = members.filter((item) => item.kind === 'JournalEntry').length;
  const folders = new Set();
  for (const member of members) {
    let child = member.folder;
    while (child !== path && child.startsWith(path + '/')) {
      folders.add(child);
      child = child.slice(0, child.lastIndexOf('/'));
    }
  }
  const changed = !node || !members.length || !matchesFolderSnapshot(records, members);
  const dirty = () => members.some((item) => isDirty(item.id));
  const reason = partial
    ? 'The folder list is incomplete. Refresh before deleting.'
    : changed
      ? 'Contents changed. Reopen this command.'
      : dirty()
        ? 'Save changes in this folder first.'
        : members.length > MAX_FOLDER_MOVE_RECORDS
          ? 'Archive smaller folders first. Up to ' +
            MAX_FOLDER_MOVE_RECORDS +
            ' records at a time.'
          : null;
  return (
    <form
      className={styles.createForm}
      aria-label="Delete folder"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && !reason && !dirty()) onDelete({ source: path, members });
      }}
    >
      <strong className={styles.commandTitle}>Delete {path}?</strong>
      <small>
        Move to Archive with {notes} {notes === 1 ? 'note' : 'notes'} and {folders.size}{' '}
        {folders.size === 1 ? 'subfolder' : 'subfolders'}. You can restore items individually.
      </small>
      {protectedFolder && <small>Password protection stays on in Archive.</small>}
      {reason && <small role="alert">{reason}</small>}
      <div className={styles.toolbar}>
        <button type="button" className="cancel" autoFocus onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="add" disabled={disabled || Boolean(reason)}>
          Delete folder
        </button>
      </div>
    </form>
  );
}
