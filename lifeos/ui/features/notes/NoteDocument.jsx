import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, BookOpen, Check, Code2, Download, Pencil, Settings2 } from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { tagsOf } from '../../../domain/journal.mjs';
import { MarkdownPreview } from '../record-editor/JournalBody.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { AtomicMarkdownEditor } from './AtomicMarkdownEditor.jsx';
import styles from './NotesWorkspace.module.css';
import { exportMarkdown } from './note-export.mjs';
import { Backlinks } from './Backlinks.jsx';
import { MermaidDiagrams } from './MermaidDiagrams.jsx';
import { Attachments, downloadAttachment } from '../attachments/Attachments.jsx';
import { attachmentId, attachmentMarkdown } from './attachment-links.mjs';

const modeLabels = [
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
  registry,
  onBack,
  onMetadata,
  onTag,
  wiki,
  attachments,
  accessoryHost,
  accessoryBlocked,
}) {
  const [controller, setController] = useState(null);
  useEffect(() => {
    setController(registry.open(record));
  }, [registry, record]);
  useEffect(() => {
    const id = record.id;
    return () => registry.close(id);
  }, [registry, record.id]);
  if (!controller) return <Spinner label="Opening document" />;
  return (
    <DocumentBody
      record={record}
      controller={controller}
      onBack={onBack}
      onMetadata={onMetadata}
      onTag={onTag}
      wiki={wiki}
      attachments={attachments}
      accessoryHost={accessoryHost}
      accessoryBlocked={accessoryBlocked}
    />
  );
}

function DocumentBody({
  record,
  controller,
  onBack,
  onMetadata,
  onTag,
  wiki,
  attachments,
  accessoryHost,
  accessoryBlocked,
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [mode, setMode] = useState('live');
  const [reloadError, setReloadError] = useState('');
  const [fileError, setFileError] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInput = useRef(null);
  const editorApi = useRef(null);
  const [revealFiles, setRevealFiles] = useState(0);
  const [insertAtCursor, setInsertAtCursor] = useState(false);

  function revealAttachments() {
    setFileError('');
    setInsertAtCursor(true);
    setRevealFiles((value) => value + 1);
  }
  function beginTitle() {
    // iOS needs the focus call inside the initiating user gesture.
    flushSync(() => {
      if (mode === 'reading') setMode('live');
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
          'The document changed. Return to the editor and select the insertion point again.',
        );
        return;
      }
      setInsertAtCursor(false);
      return;
    }
    const body = controller.getSnapshot().body;
    const separator = body ? '\n\n' : '';
    controller.edit(body + separator + attachmentMarkdown(item));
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
  return (
    <div className={styles.document} data-document-mode={mode}>
      <div className={styles.documentToolbar}>
        <button type="button" className="ghost-button" onClick={onBack} aria-label="Back to notes">
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <span
          className={styles.saveState}
          role="status"
          aria-label="Document save status"
          data-save-phase={state.phase}
          title={phaseLabels[state.phase]}
        >
          {state.phase === 'saving' ? (
            <Spinner />
          ) : state.phase === 'clean' ? (
            <Check size={15} aria-hidden="true" />
          ) : null}
          <span>{phaseLabels[state.phase]}</span>
        </span>
        <div className={styles.modes} role="group" aria-label="Document mode">
          {modeLabels.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              <Icon size={18} aria-hidden="true" />
            </button>
          ))}
        </div>
        <ActionMenu
          label="Document options"
          variant="system"
          actions={[
            {
              label: 'Edit note',
              icon: Settings2,
              disabled: state.phase !== 'clean',
              onSelect: onMetadata,
            },
            {
              label: 'Export Markdown',
              icon: Download,
              onSelect: () => exportMarkdown(state.title.trim() || record.title, state.body),
            },
          ]}
        />
      </div>
      <div className={styles.documentContent}>
        <h2 className={styles.documentTitle} aria-label={state.title.trim() || 'Untitled'}>
          {editingTitle ? (
            <input
              ref={titleInput}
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
              aria-label="Rename note"
              title="Edit note title"
              onClick={beginTitle}
            >
              {state.title.trim() || 'Untitled'}
            </button>
          )}
        </h2>
        {(record.data.folder || tagsOf(record.data.tags).length > 0) && (
          <div className={styles.tags}>
            {record.data.folder && <small>{record.data.folder}</small>}
            {tagsOf(record.data.tags).map((tag) => (
              <button key={tag} type="button" onClick={() => onTag(tag)}>
                #{tag}
              </button>
            ))}
          </div>
        )}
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
          wiki={{ ...wiki, openAttachment }}
          accessoryHost={accessoryHost}
          accessoryBlocked={accessoryBlocked || editingTitle}
          onAttachments={attachments ? revealAttachments : undefined}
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
        {mode !== 'source' && <MermaidDiagrams source={state.body} />}
        {fileError && <p role="alert">{fileError}</p>}
        {attachments && insertAtCursor && (
          <button
            type="button"
            className="ghost-button"
            onClick={() => {
              setInsertAtCursor(false);
              setFileError('');
            }}
          >
            Cancel cursor insertion
          </button>
        )}
        {attachments && (
          <Attachments
            key={record.id}
            record={record}
            onInsert={insertAttachment}
            reveal={revealFiles}
            insertAtCursor={insertAtCursor}
            writesDisabled={state.phase !== 'clean'}
          />
        )}
        <Backlinks record={record} wiki={wiki} />
      </div>
    </div>
  );
}
