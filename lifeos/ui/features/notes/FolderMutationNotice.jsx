import React, { useSyncExternalStore } from 'react';

export function FolderMutationNotice({ mutations, inNotes }) {
  const state = useSyncExternalStore(mutations.subscribe, mutations.getSnapshot);
  if (state.phase === 'idle' || (inNotes && state.phase === 'saving')) return null;
  let message = 'Saving folder change…';
  if (state.phase === 'unknown')
    message = 'Folder change not confirmed. Retry the original request.';
  if (state.phase === 'error')
    message = 'Folder change rejected: ' + state.error + '. Refresh before trying again.';
  return (
    <div className="warning" role="status" data-folder-phase={state.phase}>
      <span>{message}</span>
      {state.phase === 'unknown' && (
        <button type="button" onClick={() => void mutations.retry()}>
          Retry folder change
        </button>
      )}
      {state.phase === 'error' && (
        <button type="button" onClick={mutations.dismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}
