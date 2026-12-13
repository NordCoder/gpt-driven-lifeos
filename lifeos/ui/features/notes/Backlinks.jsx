import React, { useState } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';

export function Backlinks({ record, wiki }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try {
      setResult(await wiki.backlinks(record));
    } catch {
      setResult({ error: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      data-note-backlinks=""
      onToggle={(event) => {
        if (event.currentTarget.open && !busy) void load();
      }}
    >
      <summary>Backlinks</summary>
      {busy && <Spinner label="Loading backlinks" />}
      {result?.error && (
        <button onClick={load} type="button">
          Retry backlinks
        </button>
      )}
      {result?.partial && <p>Partial index: first 250 notes. Backlinks may be incomplete.</p>}
      {result?.items?.length === 0 && <p>No backlinks in the loaded index.</p>}
      {result?.items?.map((note) => (
        <button
          key={note.id}
          className="browse-row"
          type="button"
          onClick={() => wiki.open(note.id)}
        >
          {note.title}
        </button>
      ))}
    </details>
  );
}
