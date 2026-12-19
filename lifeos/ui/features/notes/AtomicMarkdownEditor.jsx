import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView, ViewPlugin, drawSelection, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands';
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
import { applyFormulas, liveMath } from './live-math.mjs';
import { createNoteAnalyzer } from './note-analyzer.mjs';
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

const checklistSelector = 'input.cm-atomic-task-checkbox';

// Atomic renders native checkboxes without labels and recycles them on scroll.
// Read the rendered line so markup and link targets stay out of the name.
function labelChecklist(view, restoreAt = null) {
  for (const box of view.contentDOM.querySelectorAll(checklistSelector)) {
    const label = box.closest('.cm-line')?.textContent?.trim() || 'Checklist item';
    if (box.getAttribute('aria-label') !== label) box.setAttribute('aria-label', label);
    if (restoreAt !== null && view.posAtDOM(box) === restoreAt) {
      queueMicrotask(() => {
        if (box.isConnected && view.root.activeElement === box.ownerDocument.body)
          box.focus({ preventScroll: true });
      });
    }
  }
}

const checklistLabels = ViewPlugin.define(() => {
  let restoreAt = null;
  return {
    update({ view, docChanged, transactions }) {
      // Space replaces the focused widget. Remember its offset before the redraw,
      // skipping server refreshes and leaving the text cursor alone.
      restoreAt = null;
      if (
        !docChanged ||
        transactions.some((tr) => tr.annotation(Transaction.addToHistory) === false)
      )
        return;
      const active = view.root.activeElement;
      if (active?.matches(checklistSelector) && view.contentDOM.contains(active))
        restoreAt = view.posAtDOM(active);
    },
    docViewUpdate(view) {
      labelChecklist(view, restoreAt);
      restoreAt = null;
    },
  };
});

function liveExtensions(links) {
  const onLinkClick = (raw) => {
    if (attachmentId(raw)) links.current.openAttachment?.(raw);
    else openLink(raw);
  };
  return [
    atomicMarkdownSyntax,
    inlinePreview({ onLinkClick }),
    checklistLabels,
    tables({ onLinkClick }),
    wikiLinks({
      suggest: async (query) => links.current.suggest(query),
      resolve: async (target) => links.current.resolve(target),
      onOpen: (target) => links.current.open(target),
    }),
    liveMath,
  ];
}

export function AtomicMarkdownEditor({ controller, body, mode, wiki, editorApi, onDiagrams }) {
  const [analyzer] = useState(createNoteAnalyzer);
  const sourceMode = mode === 'source';
  const hadDiagrams = useRef(false);
  const links = useRef(wiki);
  useEffect(() => {
    links.current = wiki;
  }, [wiki]);
  const host = useRef(null);
  const instance = useRef(null);
  const [preview] = useState(() => new Compartment());
  const [unavailable, setUnavailable] = useState(false);
  const heldSelection = useRef(null);
  const composition = useRef(false);

  useLayoutEffect(() => {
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
            },
            compositionend() {
              composition.current = false;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !applying) controller.edit(update.state.sliceDoc());
            // Returning to the document and selecting a different position
            // invalidates a previously held file insertion point.
            if (update.selectionSet && update.view.hasFocus) heldSelection.current = null;
          }),
        ],
      }),
    });
    labelChecklist(view);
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
      readAnchor(edge) {
        if (edge < view.documentTop) return null;
        const x = view.contentDOM.getBoundingClientRect().left + 6;
        const from = view.posAtCoords({ x, y: edge + 12 });
        const box = from === null ? null : view.coordsAtPos(from);
        return box ? { from, offset: edge - box.top } : null;
      },
      anchorDelta({ from, offset }, edge) {
        if (!view.dom.getClientRects().length || from > view.state.doc.length) return null;
        const top = view.coordsAtPos(from)?.top ?? view.documentTop + view.lineBlockAt(from).top;
        return top + offset - edge;
      },
      holdSelection() {
        heldSelection.current = null;
        if (
          view.composing ||
          composition.current ||
          view.state.sliceDoc() !== controller.getSnapshot().body
        )
          return false;
        heldSelection.current = { doc: view.state.doc, selection: view.state.selection.main };
        view.contentDOM.blur();
        return true;
      },
      clearSelection() {
        heldSelection.current = null;
      },
      focus() {
        view.focus();
      },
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
    if (sourceMode !== (view.dom.dataset.editorMode === 'source')) {
      view.dispatch({ effects: preview.reconfigure(sourceMode ? [] : liveExtensions(links)) });
    }
    view.dom.dataset.editorMode = mode;
    if (mode !== 'reading') view.requestMeasure();
  }, [mode, preview, sourceMode]);

  useEffect(() => () => analyzer.dispose(), [analyzer]);
  useEffect(() => {
    if (sourceMode) return;
    const view = instance.current?.view;
    const snapshot = view?.state.doc;
    // Use CodeMirror's line offsets for widgets, never rewrite the saved Markdown.
    return analyzer.read(snapshot?.toString() ?? body, ({ formulas, diagrams }) => {
      if (view && view.state.doc !== snapshot) return;
      if (view) applyFormulas(view, formulas);
      if (hadDiagrams.current || diagrams.length) onDiagrams(diagrams);
      hadDiagrams.current = diagrams.length > 0;
    });
  }, [analyzer, body, sourceMode, onDiagrams]);

  return (
    <div className={styles.editorHost + ' atomic-cm-editor'} hidden={mode === 'reading'}>
      {unavailable && <p role="alert">Editor unavailable. Switch to Reading or Edit note.</p>}
      <div className={styles.editorSurface} ref={host} />
    </div>
  );
}
