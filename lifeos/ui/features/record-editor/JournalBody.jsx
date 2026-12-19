import React, { useMemo, useState } from 'react';
import { previewMarkdown } from '../notes/markdown-engine.mjs';
import { RecordField } from './RecordField.jsx';
import styles from './MarkdownPreview.module.css';

export function MarkdownPreview({ source, onWikiOpen, onAttachmentOpen }) {
  // A fresh innerHTML object resets the user's selection on metadata or save updates.
  const content = useMemo(() => {
    const html = previewMarkdown(source || '');
    return html === null ? null : { __html: html };
  }, [source]);
  return content === null ? (
    <p role="alert">Preview unavailable. Your Markdown is unchanged.</p>
  ) : (
    <article
      className={styles.preview}
      aria-label="Markdown preview"
      onClick={(event) => {
        const file = event.target.closest?.('a[href^="#attachment:"]');
        if (file) {
          event.preventDefault();
          onAttachmentOpen?.(file.getAttribute('href').slice(1));
          return;
        }
        const link = event.target.closest?.('a[href^="#note:"]');
        if (!link) return;
        event.preventDefault();
        try {
          onWikiOpen?.(decodeURIComponent(link.getAttribute('href').slice(6)));
        } catch {
          // Invalid targets remain inert.
        }
      }}
      dangerouslySetInnerHTML={content}
    />
  );
}

export function JournalBody(props) {
  const [reading, setReading] = useState(false);
  return (
    <div className="journal-body">
      <button className="ghost-button" type="button" onClick={() => setReading(!reading)}>
        {reading ? 'Edit Markdown' : 'Preview Markdown'}
      </button>
      {!reading ? <RecordField {...props} /> : <MarkdownPreview source={props.value} />}
    </div>
  );
}
