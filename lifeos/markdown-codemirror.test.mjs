import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, Text } from '@codemirror/state';
import { markdownCommand } from './ui/features/notes/markdown-commands.mjs';

test('multiline commands preserve CodeMirror CRLF serialization and logical selection', () => {
  const state = EditorState.create({
    doc: 'one\r\ntwo\r\nthree',
    selection: { anchor: 0, head: 8 },
    extensions: [EditorState.lineSeparator.of('\r\n')],
  });
  const plan = markdownCommand(state.doc.toString(), state.selection.main, 'bullet');
  const next = state.update({
    ...plan,
    changes: { ...plan.changes, insert: Text.of(plan.changes.insert.split('\n')) },
  }).state;
  assert.equal(next.sliceDoc(), '- one\r\n- two\r\nthree');
  assert.equal(next.doc.lines, 3);
  assert.equal(next.selection.main.anchor, 2);
  assert.equal(next.selection.main.head, 12);
});
