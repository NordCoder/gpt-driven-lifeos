import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownCommand, visibleNotesHeight } from './ui/features/notes/markdown-commands.mjs';

const range = (anchor, head = anchor) => ({
  anchor, head, from: Math.min(anchor, head), to: Math.max(anchor, head),
});
function apply(text, selection, command) {
  const change = markdownCommand(text, selection, command);
  assert.ok(change);
  const { from, to, insert } = change.changes;
  return { text: text.slice(0, from) + insert + text.slice(to), selection: change.selection };
}
test('inline formatting preserves reversed selection and toggles its delimiters', () => {
  const bold = apply('Привет world', range(12, 7), 'bold');
  assert.equal(bold.text, 'Привет **world**');
  assert.deepEqual(bold.selection, { anchor: 14, head: 9 });
  assert.equal(apply(bold.text, range(14, 9), 'bold').text, 'Привет world');
  assert.equal(apply('**word**', range(2, 6), 'italic').text, '***word***');
  assert.equal(apply('***word***', range(3, 7), 'italic').text, '**word**');
  assert.deepEqual(apply('', range(0), 'bold'), { text: '****', selection: { anchor: 2, head: 2 } });
});
test('line commands affect the selected lines, not the next line, and preserve the caret', () => {
  const text = 'one\ntwo\nthree';
  const bullet = apply(text, range(0, 8), 'bullet');
  assert.equal(bullet.text, '- one\n- two\nthree');
  assert.deepEqual(bullet.selection, { anchor: 2, head: 12 });
  assert.equal(apply(bullet.text, range(2, 12), 'bullet').text, text);
  assert.deepEqual(apply('abc', range(1), 'task'), {
    text: '- [ ] abc', selection: { anchor: 7, head: 7 },
  });
  assert.equal(apply('## Title', range(4), 'heading').text, 'Title');
  assert.equal(apply('', range(0), 'quote').text, '> ');
});
test('wiki completion and tag input never change unrelated characters', () => {
  assert.deepEqual(apply('note ', range(5), 'wiki'), { text: 'note [[', selection: { anchor: 7 } });
  assert.equal(apply('LifeOS', range(0, 6), 'wiki').text, '[[LifeOS]]');
  assert.equal(apply('работа', range(0, 6), 'tag').text, '#работа');
  assert.equal(markdownCommand('a\nb', range(0, 3), 'wiki'), null);
  assert.equal(markdownCommand('two words', range(0, 9), 'tag'), null);
  assert.equal(markdownCommand('a', range(0, 2), 'bold'), null);
});
test('multiline code chooses a fence longer than embedded backticks', () => {
  const source = 'abc \x60\x60\x60\nxyz end';
  const result = apply(source, range(4, 11), 'code');
  assert.equal(result.text, 'abc \n\x60\x60\x60\x60\n\x60\x60\x60\nxyz\n\x60\x60\x60\x60\n end');
  assert.equal(result.text.slice(result.selection.anchor, result.selection.head), '\x60\x60\x60\nxyz');
});
test('visual viewport constrains only occlusion, including panned iOS viewport', () => {
  const base = { layoutHeight: 812, height: 812, offsetTop: 0, scale: 1, top: 0 };
  assert.equal(visibleNotesHeight(base), null);
  assert.equal(visibleNotesHeight({ ...base, height: 770 }), null);
  assert.equal(visibleNotesHeight({ ...base, height: 470 }), 470);
  assert.equal(visibleNotesHeight({ ...base, height: 470, offsetTop: 300, top: 20 }), 750);
  assert.equal(visibleNotesHeight({ ...base, height: 470, scale: 1.5 }), null);
  assert.equal(visibleNotesHeight({ ...base, layoutHeight: 390, height: 390 }), null);
  assert.equal(visibleNotesHeight({ ...base, height: NaN }), null);
});
