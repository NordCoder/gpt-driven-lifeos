import React, { useState } from 'react';
import { previewMarkdown } from '../notes/markdown-engine.mjs';
import { RecordField } from './RecordField.jsx';

export function MarkdownPreview({ source, onWikiOpen }) {
  const html = previewMarkdown(source || '');
  return html === null ? (
    <p role="alert">Preview unavailable. Your Markdown is unchanged.</p>
  ) : (
    <article
      aria-label="Markdown preview"
      onClick={(event) => {
        const link = event.target.closest?.('a[href^="#note:"]');
        if (!link) return;
        event.preventDefault();
        try {
          onWikiOpen?.(decodeURIComponent(link.getAttribute('href').slice(6)));
        } catch {
          // Invalid targets remain inert.
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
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
