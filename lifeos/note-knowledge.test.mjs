import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Marked } from 'marked';
import { markdown } from './ui/features/notes/markdown-engine.mjs';
import { analyzeMarkdown } from './ui/features/notes/markdown-analysis.mjs';
import { resolveNoteLink, suggestNoteLinks, unresolvedNoteLink } from './ui/features/notes/note-links.mjs';

const id = char => 'los_' + char.repeat(32);

test('unresolved links retain authored labels without displaying record identifiers', () => {
  const target = 'Books/Summer plans';
  assert.deepEqual(unresolvedNoteLink(target), { target, label: target, status: 'unresolved' });
  assert.equal(unresolvedNoteLink(id('c')), null);
  assert.equal(unresolvedNoteLink('x'.repeat(301)), null);
});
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

test('block prechecks preserve GFM tokens including multiline and indented constructs', () => {
  const reference = new Marked({ gfm: true });
  const blocks = [
    'Первая строка\nВторая строка\n   ===\t',
    '[ref]: #test\nЗаголовок\n-',
    'Обычный текст\n\n---\n\nЕщё текст',
    '> heading\n> ---\n> * * *\n> > 2',
    '1. Пункт\n   - часть\n\n     > цитата\n\n   ---',
    'a | b\n--- | ---\n1 | 2',
    '~~~text\n> quote\n---\n~~~',
    '<section>\nПример\n</section>\n\nПосле',
    '<!-- comment -->\n> Another',
    '---', '_ _ _', '***', '> Текст', 'Заголовок\n   -\t',
  ];
  for (const indent of ['', ' ', '   ', '    ', '\t']) {
    const source = blocks.map(block => indent + block).join('\n\n');
    assert.deepEqual(markdown.lexer(source), reference.lexer(source));
    const crlf = source.replaceAll('\n', '\r\n');
    assert.deepEqual(markdown.lexer(crlf), reference.lexer(crlf));
  }
});

test('math ranges are obtained from Marked tokens and preserve code and exact Markdown offsets', () => {
  const source = 'Formula $x^2$.\n\n$$\n\\frac{1}{2}\n$$\n\n`$literal$`\n\n~~~text\n$code$\n~~~\n';
  const ranges = analyzeMarkdown(source).formulas;
  assert.deepEqual(ranges.map(r => [source.slice(r.from,r.to),r.text,r.block]), [
    ['$x^2$','x^2',false],
    ['$$\n\\frac{1}{2}\n$$','\\frac{1}{2}',true],
  ]);
});
