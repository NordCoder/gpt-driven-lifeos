import React, { useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import styles from './NotesWorkspace.module.css';

export function FolderMutationNotice({ mutations, inNotes, onRefresh }) {
  const state = useSyncExternalStore(mutations.subscribe, mutations.getSnapshot);
  if (state.phase === 'idle' || (inNotes && state.phase === 'saving')) return null;
  const deletingNote = state.operation === 'archive_note';
  let message = deletingNote ? 'Deleting note…' : 'Saving folder change…';
  if (state.phase === 'unknown')
    message = deletingNote
      ? 'Note deletion not confirmed.'
      : 'Folder change not confirmed. Retry the original request.';
  if (state.phase === 'error')
    message = deletingNote
      ? 'Could not delete the note. Refresh and review it before trying again.'
      : 'Folder change rejected: ' + state.error + '. Refresh before trying again.';
  if (deletingNote && state.error === 'REVISION_CONFLICT')
    message = 'Note changed elsewhere. Review the latest version before deleting.';
  if (state.phase === 'error' && state.operation === 'archive_note_folder') {
    message =
      {
        REVISION_CONFLICT: 'Folder contents changed. Refresh and review the folder again.',
        ACCESS_DENIED: 'Unlock the protected folders before deleting.',
        LIMIT_EXCEEDED:
          'This folder is too large to archive at once. Archive smaller groups first.',
      }[state.error] || message;
  }
  return (
    <div
      className={inNotes ? styles.mutationNotice : 'warning'}
      role="status"
      data-folder-phase={state.phase}
    >
      <span>{message}</span>
      {state.phase === 'unknown' && (
        <button type="button" className="ghost-button" onClick={() => void mutations.retry()}>
          {deletingNote ? 'Retry note deletion' : 'Retry folder change'}
        </button>
      )}
      {state.phase === 'error' && (
        <>
          {inNotes && (deletingNote || state.error === 'REVISION_CONFLICT') && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                mutations.dismiss();
                onRefresh();
              }}
            >
              Refresh notes
            </button>
          )}
          <button
            type="button"
            className="ghost-button"
            aria-label="Dismiss"
            onClick={mutations.dismiss}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
