import React, { useEffect, useRef, useState } from 'react';
import { Compartment, EditorState, Text, Transaction } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from '@codemirror/commands';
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
import { markdownCommand } from './markdown-commands.mjs';
import { MarkdownAccessory } from './MarkdownAccessory.jsx';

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

export function AtomicMarkdownEditor({
  controller,
  body,
  mode,
  wiki,
  accessoryHost,
  accessoryBlocked,
  onAttachments,
  editorApi,
}) {
  const links = useRef(wiki);
  useEffect(() => {
    links.current = wiki;
  }, [wiki]);
  const host = useRef(null);
  const instance = useRef(null);
  const [preview] = useState(() => new Compartment());
  const [unavailable, setUnavailable] = useState(false);
  const [status, setStatus] = useState({
    focused: false,
    composing: false,
    undo: false,
    redo: false,
  });
  const [accessoryFocused, setAccessoryFocused] = useState(false);
  const heldSelection = useRef(null);
  const composition = useRef(false);

  function run(command) {
    const view = instance.current?.view;
    if (!view || mode === 'reading' || accessoryBlocked) return;
    if (command === 'keyboard') {
      view.contentDOM.blur();
      setAccessoryFocused(false);
      setStatus((previous) => ({ ...previous, focused: false }));
      return;
    }
    if (
      view.composing ||
      composition.current ||
      view.state.sliceDoc() !== controller.getSnapshot().body
    )
      return;
    if (command === 'attachment') {
      heldSelection.current = { doc: view.state.doc, selection: view.state.selection.main };
      view.contentDOM.blur();
      setAccessoryFocused(false);
      onAttachments?.();
      return;
    }
    if (command === 'undo') undo(view);
    else if (command === 'redo') redo(view);
    else {
      const change = markdownCommand(view.state.doc.toString(), view.state.selection.main, command);
      if (change)
        view.dispatch({
          ...change,
          changes: { ...change.changes, insert: Text.of(change.changes.insert.split('\n')) },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.format',
          scrollIntoView: true,
        });
    }
    view.focus();
  }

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
          EditorView.domEventHandlers({
            compositionstart() {
              composition.current = true;
              setStatus((previous) => ({ ...previous, composing: true }));
            },
            compositionend() {
              composition.current = false;
              setStatus((previous) => ({ ...previous, composing: false }));
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !applying) controller.edit(update.state.sliceDoc());
            // Returning to the document and selecting a different position
            // invalidates a previously held file insertion point.
            if (update.selectionSet && update.view.hasFocus) heldSelection.current = null;
            const next = {
              focused: update.view.hasFocus,
              composing: composition.current || update.view.composing,
              undo: undoDepth(update.state) > 0,
              redo: redoDepth(update.state) > 0,
            };
            setStatus((previous) =>
              Object.keys(next).every((key) => previous[key] === next[key]) ? previous : next,
            );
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
    const bridge = {
      insertHeld(text) {
        const held = heldSelection.current;
        if (
          !held ||
          held.doc !== view.state.doc ||
          view.composing ||
          composition.current ||
          view.state.sliceDoc() !== controller.getSnapshot().body
        )
          return false;
        const { from, to } = held.selection;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.format',
          scrollIntoView: true,
        });
        heldSelection.current = null;
        view.focus();
        return true;
      },
    };
    editorApi.current = bridge;
    return () => {
      if (editorApi.current === bridge) editorApi.current = null;
      instance.current = null;
      heldSelection.current = null;
      composition.current = false;
      view.destroy();
    };
  }, [controller, preview, editorApi]);

  useEffect(() => {
    // The controller may already have received another keystroke between
    // React rendering and this effect. Never replace it with an older prop.
    instance.current?.replace(controller.getSnapshot().body);
  }, [body, controller]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let height = viewport.height;
    let frame = 0;
    function resize() {
      const shrank = viewport.height < height - 12;
      height = viewport.height;
      if (!shrank || Math.abs(viewport.scale - 1) > 0.02) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const view = instance.current?.view;
        if (view?.hasFocus) {
          view.requestMeasure();
          view.dispatch({ scrollIntoView: true });
        }
      });
    }
    viewport.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', resize);
    };
  }, []);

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
      <MarkdownAccessory
        host={accessoryHost}
        status={status}
        run={run}
        attachments={Boolean(onAttachments)}
        active={
          (status.focused || accessoryFocused) &&
          mode !== 'reading' &&
          !accessoryBlocked &&
          !unavailable
        }
        onFocusChange={setAccessoryFocused}
      />
    </div>
  );
}
