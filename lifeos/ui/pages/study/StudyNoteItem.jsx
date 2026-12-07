import React from 'react';
import { FileText } from 'lucide-react';

export function NoteItem({ note, onOpen }) {
  return (
    <button
      type="button"
      className="study-item study-note"
      onClick={() => onOpen?.('JournalEntry', note)}
    >
      <FileText size={16} aria-hidden="true" />
      <span className="study-item-title">{note.title}</span>
      <span className="study-item-meta">{note.data?.date || 'Note'}</span>
    </button>
  );
}
