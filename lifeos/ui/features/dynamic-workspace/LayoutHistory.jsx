import React, { useState } from 'react';
import { Spinner, BusyContent } from '../../shared/ui/Spinner.jsx';
import { api } from '../../shared/api/client.mjs';
import { historyLayouts } from './builder-model.mjs';

export function LayoutHistory({ recordId, kinds, onApply, disabled }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({
    items: [],
    cursor: null,
    loaded: false,
    error: '',
    busy: false,
  });
  async function load(cursor = null) {
    setState((previous) => ({ ...previous, error: '', busy: true }));
    try {
      const result = await api('history', {
        id: recordId,
        limit: 10,
        ...(cursor ? { cursor } : {}),
      });
      const entries = historyLayouts(result.items, recordId, kinds);
      setState((previous) => ({
        items: cursor ? [...previous.items, ...entries] : entries,
        cursor: result.next_cursor,
        loaded: true,
        error: '',
        busy: false,
      }));
    } catch (caught) {
      setState((previous) => ({
        ...previous,
        busy: false,
        error: caught.code || 'Could not load history',
      }));
    }
  }
  return (
    <section className="builder-history">
      <button
        type="button"
        className="ghost-button"
        aria-expanded={open}
        aria-busy={state.busy || undefined}
        disabled={disabled}
        onClick={() => {
          if (!open && !state.loaded && !state.busy) void load();
          setOpen(!open);
        }}
      >
        Revision history
        {state.busy && !state.cursor && <Spinner />}
      </button>
      {open && (
        <>
          <p className="planning-caption">
            Apply an earlier layout to this draft. Other page settings stay unchanged. Save to
            publish a new revision.
          </p>
          {state.error && (
            <p role="alert" className="form-error">
              {state.error}{' '}
              <button type="button" className="ghost-button" onClick={() => void load()}>
                Retry
              </button>
            </p>
          )}
          {state.items.map((entry) => (
            <div className="builder-history-row" key={entry.revision}>
              <span>
                Revision {entry.revision} · {entry.layout.length} blocks{' '}
                <small>{new Date(entry.date).toLocaleString()}</small>
              </span>
              <button
                type="button"
                className="ghost-button"
                disabled={disabled}
                onClick={() => {
                  if (
                    window.confirm('Replace the draft layout with revision ' + entry.revision + '?')
                  )
                    onApply(entry.layout);
                }}
              >
                Use revision {entry.revision}
              </button>
            </div>
          ))}
          {!state.busy && state.loaded && !state.items.length && (
            <p>No valid layouts in loaded history.</p>
          )}
          {state.cursor && (
            <button
              type="button"
              className="ghost-button"
              disabled={state.busy}
              aria-busy={state.busy || undefined}
              onClick={() => void load(state.cursor)}
            >
              <BusyContent busy={state.busy}>Load older revisions</BusyContent>
            </button>
          )}
        </>
      )}
    </section>
  );
}
