import React, { useEffect, useState } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';

export function Backlinks({ record, wiki, onOpen }) {
  const [load] = useState(() => wiki.backlinks);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    setResult(null);
    load(record).then(
      (value) => {
        if (active) setResult(value);
      },
      () => {
        if (active) setResult({ error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [load, record, attempt]);
  return (
    <div data-note-backlinks="">
      {!result && <Spinner label="Loading backlinks" />}
      {result?.error && (
        <button onClick={() => setAttempt((value) => value + 1)} type="button">
          Retry backlinks
        </button>
      )}
      {result?.partial && (
        <p>Some documents were not fully indexed. Backlinks may be incomplete.</p>
      )}
      {result?.items?.length === 0 && <p>No backlinks in the loaded index.</p>}
      {result?.items?.map((note) => (
        <button
          key={note.id}
          className="browse-row"
          type="button"
          onClick={() => {
            onOpen();
            void wiki.open(note.id);
          }}
        >
          {note.title}
        </button>
      ))}
    </div>
  );
}
