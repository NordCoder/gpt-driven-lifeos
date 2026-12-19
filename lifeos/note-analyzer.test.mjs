import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { analyzeMarkdown, noFeatures } from './ui/features/notes/markdown-analysis.mjs';
import { markdown } from './ui/features/notes/markdown-engine.mjs';
import { createNoteAnalyzer } from './ui/features/notes/note-analyzer.mjs';
import { applyFormulas, liveMath } from './ui/features/notes/live-math.mjs';

const plain = 'Заметки к курсу\n\n'.repeat(2400);
const large = (expression) => plain + '$' + expression + '$\n\n~~~mermaid\nA-->B\n~~~';

function fakeWorker() {
  const calls = [];
  let terminated = false;
  return {
    calls,
    get terminated() { return terminated; },
    terminate() { terminated = true; },
    postMessage(data) { calls.push(data); },
    reply(index) {
      const job = calls[index];
      this.onmessage({ data: { id: job.id, result: analyzeMarkdown(job.source) } });
    },
  };
}

test('one shared pass for math and diagrams, no worker for short or plain notes', t => {
  const start = t.mock.fn();
  const analyzer = createNoteAnalyzer(start);
  const lexer = t.mock.method(markdown, 'lexer');
  const results = [];
  analyzer.read(plain, result => results.push(result));
  assert.equal(lexer.mock.callCount(), 0);
  analyzer.read('$a$\n\n~~~mermaid\nA-->B\n~~~', result => results.push(result));
  assert.equal(lexer.mock.callCount(), 1);
  assert.deepEqual(results[0], noFeatures);
  assert.equal(results[1].formulas[0].text, 'a');
  assert.deepEqual(results[1].diagrams, ['A-->B']);
  assert.equal(start.mock.callCount(), 0);
  analyzer.dispose();
});

test('one active scan, one latest snapshot, no stale result on replacement or close', () => {
  const worker = fakeWorker();
  const analyzer = createNoteAnalyzer(() => worker);
  const results = [];
  const save = result => results.push(result.formulas[0]?.text);
  const cancel = analyzer.read(large('one'), save);
  analyzer.read(large('two'), save);
  analyzer.read(large('three'), save);
  cancel();
  assert.equal(worker.calls.length, 1);
  worker.reply(0);
  assert.deepEqual(results, []);
  assert.equal(worker.calls.length, 2);
  assert.equal(worker.calls[1].source, large('three'));
  worker.reply(1);
  assert.deepEqual(results, ['three']);
  analyzer.read(large('four'), save);
  analyzer.read('Plain', save);
  worker.reply(2);
  assert.deepEqual(results, ['three', undefined]);
  const stop = analyzer.read(large('five'), save);
  stop();
  worker.reply(3);
  analyzer.read(large('six'), save);
  analyzer.dispose();
  worker.reply(4);
  assert.equal(worker.terminated, true);
  assert.deepEqual(results, ['three', undefined]);
});

test('worker startup failure defers the latest read and cancels work on close', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const start = t.mock.fn(() => { throw new Error('Blocked'); });
  const analyzer = createNoteAnalyzer(start);
  const received = [];
  const save = result => received.push(result.formulas[0].text);
  analyzer.read(large('old'), save);
  analyzer.read(large('current'), save);
  assert.deepEqual(received, []);
  t.mock.timers.tick(500);
  assert.deepEqual(received, ['current']);
  analyzer.read(large('cancel'), save);
  analyzer.dispose();
  t.mock.timers.tick(500);
  assert.deepEqual(received, ['current']);
  assert.equal(start.mock.callCount(), 1);
});

test('widgets follow untouched text and disappear as soon as their own source changes', () => {
  const doc = 'Intro\n\nЦена $x^2$.';
  const view = {
    state: EditorState.create({ doc, extensions: [liveMath] }),
    dispatch(spec) { this.state = this.state.update(spec).state; },
  };
  const widgets = () => view.state.field(liveMath);
  applyFormulas(view, analyzeMarkdown(doc).formulas);
  assert.equal(widgets().decorations.size, 1);
  view.dispatch({ changes: { from: 0, insert: '⭐ ' } });
  const { from, to } = widgets().ranges[0];
  assert.equal(view.state.sliceDoc(from, to), '$x^2$');
  view.dispatch({ selection: { anchor: from + 1 } });
  assert.equal(widgets().decorations.size, 0);
  view.dispatch({ selection: { anchor: 0 } });
  assert.equal(widgets().decorations.size, 1);
  view.dispatch({ changes: { from: from + 1, to, insert: '' } });
  assert.deepEqual(widgets().ranges, []);
  assert.equal(widgets().decorations.size, 0);
});
