import React from 'react';
import { NoteDocument } from './NoteDocument.jsx';
import { noteSpaceRoute } from './notes-routes.mjs';
import { useWikiNavigation } from './useWikiNavigation.mjs';
import styles from './NotesWorkspace.module.css';

export function StandaloneNote({ record, registry, onNavigate, onOpen, attachments }) {
  const { wiki, linkError } = useWikiNavigation({ records: [record], onNavigate });
  return (
    <section className={styles.markdown} data-notes-workspace="">
      {linkError && <p role="alert">{linkError}</p>}
      <NoteDocument
        record={record}
        registry={registry}
        onBack={() => onNavigate(noteSpaceRoute(record))}
        onMetadata={() => onOpen('JournalEntry', record)}
        onTag={() => onNavigate(noteSpaceRoute(record))}
        wiki={wiki}
        attachments={attachments}
      />
    </section>
  );
}
