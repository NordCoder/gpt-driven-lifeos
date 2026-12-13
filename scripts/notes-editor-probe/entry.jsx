// Isolated candidate only: never included in the LifeOS production bundle.
import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap, drawSelection } from '@codemirror/view';
import { history, historyKeymap, defaultKeymap, undo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import {
  inlinePreview, highlightMarkdown, atomicEditorTheme, atomicMarkdownSyntax, tables,
} from '@atomic-editor/editor';
import '@atomic-editor/editor/styles.css';
import './probe.css';

const source = [
  '# Heading', '', 'A **bold** word and *emphasis*.', '',
  '- [ ] Check this', '', '| Key | Value |', '| --- | --- |', '| one | two |',
  '', '~~~js', 'const x = 1;', '~~~', '',
  '<script>window.__unexpectedExecution = true</script>',
  '', '[unsafe](javascript:alert(1))',
  '', '![remote](https://example.invalid/probe.png)',
  '', '![same origin](/probe-image.png)',
  '', '<img src="/probe-image.png" onerror="window.__unexpectedExecution = true">',
  '', 'End.',
].join('\n');
const tableSource = [
  '# Table image capability', '', '| Item | Preview |', '| --- | --- |',
  '| image | ![sample](/probe-image.png) |', '', 'End.',
].join('\n');

function Probe() {
  const parent = useRef(null);
  useEffect(() => {
    const preview = new Compartment();
    const requestedLinks = [];
    const tableMode = new URLSearchParams(location.search).has('tables');
    const onLinkClick = url => requestedLinks.push(url); // No navigation in this probe.
    const live = () => [
      atomicMarkdownSyntax,
      inlinePreview({ onLinkClick }),
      ...(tableMode ? [tables({ onLinkClick })] : []),
    ];
    const initial = tableMode ? tableSource : source;
    let changes = [];
    const view = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: initial,
        selection: { anchor: initial.length },
        extensions: [
          EditorView.cspNonce.of(document.querySelector('meta[name="notes-style-nonce"]').content),
          history(),
          drawSelection(),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage, extensions: highlightMarkdown }),
          atomicEditorTheme,
          preview.of(live()),
          EditorView.updateListener.of(update => {
            if (update.docChanged) changes.push(update.state.doc.toString());
          }),
        ],
      }),
    });
    window.notesProbe = {
      initial,
      source: () => view.state.doc.toString(),
      changes: () => [...changes],
      links: () => [...requestedLinks],
      end: () => {
        view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
        view.focus();
      },
      live: enabled => view.dispatch({ effects: preview.reconfigure(enabled ? live() : []) }),
      undo: () => undo(view),
    };
    return () => { view.destroy(); delete window.notesProbe; };
  }, []);
  return <main className="atomic-cm-editor" ref={parent} />;
}
createRoot(document.getElementById('root')).render(<Probe />);
