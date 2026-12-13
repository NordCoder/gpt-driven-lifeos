import React, { useEffect, useState } from 'react';
import { ChevronDown, FileText, Plus } from 'lucide-react';
import { readAll } from '../../shared/api/pagination.mjs';
import { Spinner } from '../../shared/ui/Spinner.jsx';

export function LinkedNotes({ owner, onOpen, onAdd }) {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const field = owner.kind === 'Project' ? 'project_id' : 'area_id';
  // A confirmed save or workspace refresh replaces the owner snapshot.
  useEffect(() => {
    if (!open) return;
    let active = true;
    readAll({ kind: 'JournalEntry', [field]: owner.id }).then(
      (result) => {
        if (active) setSnapshot({ owner, ...result });
      },
      () => {
        if (active) setSnapshot({ owner, error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [open, owner, field, attempt]);
  const current = snapshot?.owner === owner ? snapshot : null;
  const notes =
    current?.items?.filter((note) => note[field] === owner.id && !note.archived_at) ?? [];
  return (
    <section className="browse-list linked-notes">
      <div className="browse-group-heading">
        <button
          className="browse-group-toggle"
          type="button"
          aria-expanded={open}
          onClick={() => {
            setSnapshot(null);
            setOpen(!open);
          }}
        >
          <ChevronDown
            className={'browse-group-chevron' + (open ? ' is-expanded' : '')}
            size={16}
            aria-hidden="true"
          />
          Notes
          {open && !current && <Spinner label="Loading notes" />}
        </button>
        <button
          className="browse-group-add"
          type="button"
          aria-label="Add linked note"
          onClick={() => onAdd('JournalEntry', { [field]: owner.id })}
        >
          <Plus size={18} />
        </button>
      </div>
      {open && (
        <div className="browse-card">
          {current?.error ? (
            <button
              type="button"
              className="browse-row"
              onClick={() => {
                setSnapshot(null);
                setAttempt((n) => n + 1);
              }}
            >
              Retry notes
            </button>
          ) : current && !notes.length ? (
            <p className="browse-empty">No notes yet</p>
          ) : null}
          {notes.map((note) => (
            <button
              type="button"
              className="browse-row"
              key={note.id}
              onClick={() => onOpen('JournalEntry', note)}
            >
              <span className="browse-icon">
                <FileText />
              </span>
              <span className="browse-row-label">{note.title}</span>
              <small>{note.data.date}</small>
            </button>
          ))}
          {current?.partial && <p className="warning">Only the first 250 notes are loaded.</p>}
        </div>
      )}
    </section>
  );
}
