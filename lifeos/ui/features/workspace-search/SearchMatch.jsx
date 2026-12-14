import React from 'react';

export function SearchMatch({ text, query }) {
  const match = query?.trim();
  if (!match) return text;
  const start = text.toLocaleLowerCase().indexOf(match.toLocaleLowerCase());
  if (start < 0) return text;
  const end = start + match.length;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

export function SearchExcerpt({ body, query }) {
  const match = query?.trim().normalize('NFC');
  if (!match || !body) return null;
  const text = body.normalize('NFC');
  const position = text.toLowerCase().indexOf(match.toLowerCase());
  if (position < 0) return null;
  const start = Math.max(0, position - 24);
  const end = position + match.length;
  return (
    <small className="search-excerpt">
      {start > 0 && '…'}
      {text.slice(start, position)}
      <mark>{text.slice(position, end)}</mark>
      {text.slice(end, end + 50)}
      {end + 50 < text.length && '…'}
    </small>
  );
}
