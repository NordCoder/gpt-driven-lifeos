import React, { useSyncExternalStore } from 'react';

function DraftRow({ entry, registry }) {
  const { id, title, controller } = entry;
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  return (
    <details>
      <summary>
        {title} — {state.phase}
      </summary>
      <textarea aria-label={'Unsaved Markdown: ' + title} value={state.body} readOnly rows={5} />
      {['dirty', 'error', 'unknown'].includes(state.phase) && (
        <button type="button" onClick={() => void controller.save()}>
          Retry save
        </button>
      )}
      {['dirty', 'error', 'conflict'].includes(state.phase) && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Discard this unsaved local draft?')) registry.discard(id);
          }}
        >
          Discard local draft
        </button>
      )}
    </details>
  );
}

export function NoteDraftRecovery({ registry }) {
  const entries = useSyncExternalStore(registry.subscribe, registry.getSnapshot);
  if (!entries.length) return null;
  return (
    <details className="warning">
      <summary>Unsaved note drafts ({entries.length})</summary>
      <p>
        Unconfirmed Markdown is retained in this tab, including reloads when browser storage is
        available. Copy it before closing the tab.
      </p>
      {entries.map((entry) => (
        <DraftRow key={entry.id} entry={entry} registry={registry} />
      ))}
    </details>
  );
}
