import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  ArrowLeft,
  BookOpen,
  Code2,
  Download,
  Link,
  Paperclip,
  Pencil,
  Search,
  Settings2,
  Trash2,
  Star,
} from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { MarkdownPreview } from '../record-editor/JournalBody.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { useReadingPlace } from './useReadingPlace.mjs';
import { AtomicMarkdownEditor } from './AtomicMarkdownEditor.jsx';
import styles from './NotesWorkspace.module.css';
import { exportMarkdown } from './note-export.mjs';
import { Backlinks } from './Backlinks.jsx';
import { MermaidDiagrams } from './MermaidDiagrams.jsx';
import {
  Attachments,
  downloadAttachment,
  useAttachmentPhase,
} from '../attachments/Attachments.jsx';
import { NoteDetailsPanel } from './NoteDetailsPanel.jsx';
import { attachmentId, attachmentMarkdown } from './attachment-links.mjs';

const editingModes = [
  ['live', 'Live Preview', Pencil],
  ['source', 'Source', Code2],
  ['reading', 'Reading', BookOpen],
];

const phaseLabels = {
  clean: 'Saved',
  dirty: 'Unsaved',
  saving: 'Saving',
  unknown: 'Save not confirmed',
  error: 'Could not save',
  conflict: 'Version conflict',
};

export function NoteDocument({
  record,
  privateNote,
  places,
  reader,
  registry,
  onBack,
  onMetadata,
  onDelete,
  onFavorite,
  wiki,
  attachments,
  controlsHost,
  controlsBlocked,
  onSearch,
}) {
  const [controller, setController] = useState(null);
  useLayoutEffect(() => {
    setController(registry.open(record, privateNote));
  }, [registry, record, privateNote]);
  useEffect(() => {
    const id = record.id;
    return () => registry.close(id);
  }, [registry, record.id]);
  if (!controller) return <Spinner label="Opening document" />;
  return (
    <DocumentBody
      record={record}
      reader={reader}
      places={places}
      controller={controller}
      onBack={onBack}
      onMetadata={onMetadata}
      onDelete={onDelete}
      onFavorite={onFavorite}
      wiki={wiki}
      attachments={attachments}
      controlsHost={controlsHost}
      controlsBlocked={controlsBlocked}
      onSearch={onSearch}
    />
  );
}

function DocumentBody({
  record,
  places,
  reader,
  controller,
  onBack,
  onMetadata,
  onDelete,
  onFavorite,
  wiki,
  attachments,
  controlsHost,
  controlsBlocked,
  onSearch,
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const editorApi = useRef(null);
  const { mode, editingMode, changeMode } = useReadingPlace({
    places,
    reader,
    id: record.id,
    revision: state.revision,
    editorApi,
  });
  const [diagrams, setDiagrams] = useState([]);
  const [reloadError, setReloadError] = useState('');
  const [fileError, setFileError] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInput = useRef(null);
  const [panel, setPanel] = useState(null);
  const panelRef = useRef(null);
  const attachmentPhase = useAttachmentPhase(record.id);
  const insertAtCursor = panel === 'insert';

  function closePanel() {
    panelRef.current?.close();
    setPanel(null);
    editorApi.current?.clearSelection();
  }

  function showPanel(next) {
    setFileError('');
    if (next === 'insert' && !editorApi.current?.holdSelection()) {
      setFileError('Select an insertion point in the editor first.');
      return;
    }
    setPanel(next);
  }

  function beginTitle() {
    // iOS needs the focus call inside the initiating user gesture.
    flushSync(() => {
      if (mode === 'reading') changeMode(editingMode);
      setEditingTitle(true);
    });
    titleInput.current?.focus({ preventScroll: true });
  }

  function finishTitle() {
    const title = controller.getSnapshot().title;
    if (title.trim()) controller.editTitle(title.trim());
    setEditingTitle(false);
    if (['dirty', 'error'].includes(controller.getSnapshot().phase)) void controller.save();
  }

  function openAttachment(target) {
    const id = attachmentId(target);
    if (!id || !attachments) return;
    setFileError('');
    void downloadAttachment(record.id, id).catch(() =>
      setFileError('Attachment unavailable or download failed.'),
    );
  }
  function insertAttachment(item) {
    if (insertAtCursor) {
      if (mode === 'reading' || !editorApi.current?.insertHeld(attachmentMarkdown(item))) {
        setFileError(
          'The document changed. Close this panel and select the insertion point again.',
        );
        return;
      }
      closePanel();
      editorApi.current?.focus();
      return;
    }
    const body = controller.getSnapshot().body;
    const separator = body ? '\n\n' : '';
    controller.edit(body + separator + attachmentMarkdown(item));
    closePanel();
  }
  async function loadRemote() {
    if (!window.confirm('Discard local title and Markdown changes and load the server version?'))
      return;
    setReloadError('');
    try {
      const { record: latest } = await api('get', { id: record.id });
      if (!controller.acceptRemote(latest)) setReloadError('A newer server version is required.');
    } catch (error) {
      setReloadError(error.code || 'Could not load note');
    }
  }
  const displayTitle = state.title.trim() || 'Untitled';
  return (
    <div className={styles.document} data-document-mode={mode}>
      {controlsHost &&
        createPortal(
          <div className={styles.documentToolbar} inert={controlsBlocked}>
            <span
              className={styles.saveState}
              role="status"
              aria-label="Document save status"
              data-save-phase={state.phase}
              title={phaseLabels[state.phase]}
            >
              {state.phase === 'saving' ? (
                <Spinner />
              ) : state.phase === 'clean' ? null : (
                <span className={styles.saveDot} aria-hidden="true" />
              )}
              <span className={state.phase === 'clean' ? styles.visuallyHidden : undefined}>
                {phaseLabels[state.phase]}
              </span>
            </span>
            <div className={styles.documentPill} role="group" aria-label="Document controls">
              <button
                type="button"
                className={styles.readingToggle}
                aria-label={mode === 'reading' ? 'Resume editing' : 'Reading'}
                title={mode === 'reading' ? 'Resume editing' : 'Reading'}
                onClick={() => changeMode(mode === 'reading' ? editingMode : 'reading')}
              >
                {mode === 'reading' ? (
                  <Pencil size={22} aria-hidden="true" />
                ) : (
                  <BookOpen size={22} aria-hidden="true" />
                )}
              </button>
              <ActionMenu
                label="Document options"
                variant="system"
                busy={attachments && attachmentPhase === 'sending'}
                actions={[
                  ...editingModes.map(([value, label, icon]) => ({
                    label,
                    icon,
                    nativeGroup: 'View mode',
                    selected: mode === value,
                    onSelect: () => changeMode(value),
                  })),
                  {
                    label: 'Backlinks',
                    separatorBefore: true,
                    icon: Link,
                    onSelect: () => showPanel('backlinks'),
                  },
                  ...(attachments
                    ? [
                        {
                          label: 'Attachments',
                          icon: Paperclip,
                          detail:
                            attachmentPhase === 'unknown' ? 'Unconfirmed file change' : undefined,
                          onSelect: () => showPanel('attachments'),
                        },
                        {
                          label: 'Insert attachment at cursor',
                          icon: Paperclip,
                          disabled: mode === 'reading',
                          onSelect: () => showPanel('insert'),
                        },
                      ]
                    : []),
                  {
                    label: 'Edit note',
                    icon: Settings2,
                    disabled: state.phase !== 'clean',
                    onSelect: onMetadata,
                  },
                  {
                    label: record.data.favorite ? 'Remove from Favorites' : 'Add to Favorites',
                    icon: Star,
                    disabled:
                      !onFavorite ||
                      state.phase !== 'clean' ||
                      ['sending', 'unknown'].includes(attachmentPhase),
                    onSelect: onFavorite,
                  },
                  {
                    label: 'Delete note',
                    icon: Trash2,
                    disabled:
                      !onDelete ||
                      state.phase !== 'clean' ||
                      ['sending', 'unknown'].includes(attachmentPhase),
                    onSelect: onDelete,
                  },
                  {
                    label: 'Search workspace',
                    icon: Search,
                    separatorBefore: true,
                    onSelect: onSearch,
                  },
                  {
                    label: 'Export Markdown',
                    icon: Download,
                    onSelect: () => exportMarkdown(state.title.trim() || record.title, state.body),
                  },
                  {
                    label: 'Back to notes',
                    icon: ArrowLeft,
                    separatorBefore: true,
                    onSelect: onBack,
                  },
                ]}
              />
            </div>
          </div>,
          controlsHost,
        )}
      <div className={styles.documentContent}>
        <h2 className={styles.documentTitle} aria-label={displayTitle}>
          {editingTitle ? (
            <input
              ref={titleInput}
              enterKeyHint="done"
              aria-label="Note title"
              aria-invalid={!state.title.trim()}
              value={state.title}
              maxLength={300}
              onChange={(event) => controller.editTitle(event.target.value)}
              onBlur={finishTitle}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Enter' || event.key === 'Escape') {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
          ) : (
            <button
              type="button"
              aria-label={displayTitle + ' · Rename note'}
              title="Edit note title"
              onClick={beginTitle}
            >
              {displayTitle}
            </button>
          )}
        </h2>
        {['unknown', 'error', 'conflict'].includes(state.phase) && (
          <div className={styles.saveError} role="alert">
            <span>
              {state.phase === 'conflict'
                ? 'The note changed elsewhere. Your local draft is retained.'
                : state.phase === 'unknown'
                  ? 'Save not confirmed. Retry uses the original request.'
                  : state.error === 'INVALID_TITLE'
                    ? 'Enter a non-empty title. Your draft is retained.'
                    : 'Your draft is retained: ' + state.error}
            </span>
            {state.phase === 'conflict' ? (
              <button type="button" className="ghost-button" onClick={loadRemote}>
                Load server version
              </button>
            ) : (
              <button type="button" className="ghost-button" onClick={() => void controller.save()}>
                Retry save
              </button>
            )}
            {reloadError && <small>{reloadError}</small>}
          </div>
        )}
        <AtomicMarkdownEditor
          controller={controller}
          body={state.body}
          mode={mode}
          onDiagrams={setDiagrams}
          wiki={{ ...wiki, openAttachment }}
          editorApi={editorApi}
        />
        {mode === 'reading' && (
          <div className={styles.markdown}>
            <MarkdownPreview
              source={state.body}
              onWikiOpen={wiki.open}
              onAttachmentOpen={openAttachment}
            />
          </div>
        )}
        {mode !== 'source' && <MermaidDiagrams diagrams={diagrams} />}
        {!panel && fileError && <p role="alert">{fileError}</p>}
        {attachments && attachmentPhase === 'unknown' && !panel && (
          <button type="button" className="ghost-button" onClick={() => showPanel('attachments')}>
            File change not confirmed
          </button>
        )}
        {panel && (
          <NoteDetailsPanel
            dialogRef={panelRef}
            title={panel === 'backlinks' ? 'Backlinks' : 'Attachments'}
            onClose={closePanel}
          >
            {panel === 'backlinks' ? (
              <Backlinks record={record} wiki={wiki} onOpen={closePanel} />
            ) : (
              <>
                {fileError && <p role="alert">{fileError}</p>}
                <Attachments
                  key={record.id}
                  record={record}
                  onInsert={insertAttachment}
                  expanded
                  insertAtCursor={insertAtCursor}
                  writesDisabled={state.phase !== 'clean'}
                />
              </>
            )}
          </NoteDetailsPanel>
        )}
      </div>
    </div>
  );
}
