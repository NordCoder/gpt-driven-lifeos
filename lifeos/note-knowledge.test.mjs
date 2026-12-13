import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formulaRanges } from './ui/features/notes/live-math.mjs';
import { resolveNoteLink, suggestNoteLinks } from './ui/features/notes/note-links.mjs';

const id = char => 'los_' + char.repeat(32);
const make = (char, title, folder = '', archived_at = null) => ({
  id: id(char), kind: 'JournalEntry', title, data: { folder }, archived_at,
});

test('wiki targets are exact stable identities or unique scoped titles', () => {
  const a = make('a', 'Architecture', 'Work');
  const b = make('b', 'Architecture', 'Study');
  const c = make('c', 'Archived', '', '2026-12-13');
  const notes = [a,b,c];
  assert.equal(resolveNoteLink(notes, a.id), a);
  assert.equal(resolveNoteLink(notes, 'Architecture'), null);
  assert.equal(resolveNoteLink(notes, 'Work/Architecture'), a);
  assert.equal(resolveNoteLink(notes, c.id), null);
  assert.equal(resolveNoteLink(notes, 'https://example.invalid'), null);
  assert.deepEqual(suggestNoteLinks(notes, 'work'), [{ target:a.id, label:a.title, detail:'Work' }]);
  assert.equal(resolveNoteLink([{...a,title:'Renamed'},b],a.id).title,'Renamed');
});

test('math ranges are obtained from Marked tokens and preserve code and exact Markdown offsets', () => {
  const source = 'Formula $x^2$.\n\n$$\n\\frac{1}{2}\n$$\n\n`$literal$`\n\n~~~text\n$code$\n~~~\n';
  const ranges = formulaRanges(source);
  assert.deepEqual(ranges.map(r => [source.slice(r.from,r.to),r.text,r.block]), [
    ['$x^2$','x^2',false],
    ['$$\n\\frac{1}{2}\n$$','\\frac{1}{2}',true],
  ]);
});
