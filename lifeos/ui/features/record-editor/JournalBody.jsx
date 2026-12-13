import React, { useState } from 'react';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import { RecordField } from './RecordField.jsx';

const markdown = new Marked({
  gfm: true,
  renderer: {
    html: () => '',
    image: () => '',
  },
});

function preview(source) {
  try {
    return DOMPurify.sanitize(markdown.parse(source, { async: false }), {
      ALLOWED_TAGS: [
        'p',
        'br',
        'strong',
        'em',
        'del',
        'code',
        'pre',
        'blockquote',
        'ul',
        'ol',
        'li',
        'hr',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'table',
        'thead',
        'tbody',
        'th',
        'tr',
        'td',
        'a',
      ],
      ALLOWED_ATTR: ['href', 'title', 'start'],
      ALLOWED_URI_REGEXP: /^https?:\/\//i,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    });
  } catch {
    return null;
  }
}

export function MarkdownPreview({ source }) {
  const html = preview(source || '');
  return html === null ? (
    <p role="alert">Preview unavailable. Your Markdown is unchanged.</p>
  ) : (
    <article aria-label="Markdown preview" dangerouslySetInnerHTML={{ __html: html }} />
  );
}

export function JournalBody(props) {
  const [reading, setReading] = useState(false);
  return (
    <div className="journal-body">
      <button className="ghost-button" type="button" onClick={() => setReading(!reading)}>
        {reading ? 'Edit Markdown' : 'Preview Markdown'}
      </button>
      {!reading ? (
        <RecordField {...props} />
      ) : (
        <MarkdownPreview source={props.value} />
      )}
    </div>
  );
}
