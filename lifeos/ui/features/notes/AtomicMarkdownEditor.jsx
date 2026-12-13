import React, { useEffect, useRef, useState } from 'react';
import { Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { search, searchKeymap } from '@codemirror/search';
import {
  atomicEditorTheme,
  atomicMarkdownSyntax,
  highlightMarkdown,
  inlinePreview,
  tables,
  wikiLinks,
} from '@atomic-editor/editor';
import '@atomic-editor/editor/styles.css';
import styles from './NotesWorkspace.module.css';
import { liveMath } from './live-math.mjs';
import { attachmentId } from './attachment-links.mjs';

function openLink(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' || url.protocol === 'http:')
      window.open(url.href, '_blank', 'noopener,noreferrer');
  } catch {
    // Invalid and relative links are never automatic navigations.
  }
}

function liveExtensions(links) {
  const onLinkClick = (raw) => {
    if (attachmentId(raw)) links.current.openAttachment?.(raw);
    else openLink(raw);
  };
  return [
    atomicMarkdownSyntax,
    inlinePreview({ onLinkClick }),
    tables({ onLinkClick }),
    wikiLinks({
      suggest: async (query) => links.current.suggest(query),
      resolve: async (target) => links.current.resolve(target),
      onOpen: (target) => links.current.open(target),
    }),
    liveMath,
  ];
}

export function AtomicMarkdownEditor({ controller, body, mode, wiki }) {
  const links = useRef(wiki);
  useEffect(() => {
    links.current = wiki;
  }, [wiki]);
  const host = useRef(null);
  const instance = useRef(null);
  const [preview] = useState(() => new Compartment());
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const nonce = document.querySelector('meta[name="lifeos-style-nonce"]')?.content;
    if (!/^[a-f0-9]{32}$/.test(nonce || '')) {
      setUnavailable(true);
      return;
    }
    const initial = controller.getSnapshot().body;
    const separator =
      initial.includes('\r\n') && !initial.replaceAll('\r\n', '').includes('\n') ? '\r\n' : '\n';
    let applying = false;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: initial,
        extensions: [
          EditorState.lineSeparator.of(separator),
          EditorView.cspNonce.of(nonce),
          EditorView.contentAttributes.of({ 'aria-label': 'Note Markdown' }),
          history(),
          drawSelection(),
          search(),
          keymap.of([...historyKeymap, ...searchKeymap, ...defaultKeymap]),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage, extensions: highlightMarkdown }),
          atomicEditorTheme,
          preview.of(liveExtensions(links)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !applying) controller.edit(update.state.sliceDoc());
          }),
        ],
      }),
    });
    instance.current = {
      view,
      replace(next) {
        if (view.state.sliceDoc() === next) return;
        // A server revision is not a user keystroke. Do not send it back as
        // another mutation or put it into the user's undo history.
        applying = true;
        try {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: next },
            annotations: Transaction.addToHistory.of(false),
          });
        } finally {
          applying = false;
        }
      },
    };
    return () => {
      instance.current = null;
      view.destroy();
    };
  }, [controller, preview]);

  useEffect(() => {
    // The controller may already have received another keystroke between
    // React rendering and this effect. Never replace it with an older prop.
    instance.current?.replace(controller.getSnapshot().body);
  }, [body, controller]);

  useEffect(() => {
    const view = instance.current?.view;
    if (!view) return;
    view.dispatch({ effects: preview.reconfigure(mode === 'source' ? [] : liveExtensions(links)) });
    if (mode !== 'reading') view.requestMeasure();
  }, [mode, preview]);

  return (
    <div className={styles.editorHost + ' atomic-cm-editor'} hidden={mode === 'reading'}>
      {unavailable && <p role="alert">Editor unavailable. Switch to Reading or Edit note.</p>}
      <div className={styles.editorSurface} ref={host} />
    </div>
  );
}
