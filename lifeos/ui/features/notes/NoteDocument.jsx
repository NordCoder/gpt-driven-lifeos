import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Check, Download, Pencil } from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { tagsOf } from '../../../domain/journal.mjs';
import { MarkdownPreview } from '../record-editor/JournalBody.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { AtomicMarkdownEditor } from './AtomicMarkdownEditor.jsx';
import styles from './NotesWorkspace.module.css';
import { exportMarkdown } from './note-export.mjs';
import { Backlinks } from './Backlinks.jsx';
import { MermaidDiagrams } from './MermaidDiagrams.jsx';
import { Attachments, downloadAttachment } from '../attachments/Attachments.jsx';
import { attachmentId, attachmentMarkdown } from './attachment-links.mjs';

const modeLabels = [
  ['live', 'Live Preview'],
  ['source', 'Source'],
  ['reading', 'Reading'],
];

const phaseLabels = {
  clean: 'Saved',
  dirty: 'Unsaved',
  saving: 'Saving',
  unknown: 'Save not confirmed',
  error: 'Could not save',
  conflict: 'Version conflict',
};

export function NoteDocument({ record, registry, onBack, onMetadata, onTag, wiki, attachments }) {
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
    />
  );
}

function DocumentBody({ record, controller, onBack, onMetadata, onTag, wiki, attachments }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [mode, setMode] = useState('live');
  const [reloadError, setReloadError] = useState('');
  const [fileError, setFileError] = useState('');
  function openAttachment(target) {
    const id = attachmentId(target);
    if (!id || !attachments) return;
    setFileError('');
    void downloadAttachment(record.id, id).catch(() =>
      setFileError('Attachment unavailable or download failed.'),
    );
  }
  function insertAttachment(item) {
    const body = controller.getSnapshot().body;
    const separator = body ? '\n\n' : '';
    controller.edit(body + separator + attachmentMarkdown(item));
  }
  async function loadRemote() {
    if (!window.confirm('Discard your local Markdown draft and load the server version?')) return;
    setReloadError('');
    try {
      const { record: latest } = await api('get', { id: record.id });
      if (!controller.acceptRemote(latest)) setReloadError('A newer server version is required.');
    } catch (error) {
      setReloadError(error.code || 'Could not load note');
    }
  }
  return (
    <>
      <div className={styles.toolbar}>
        <button type="button" className="ghost-button" onClick={onBack} aria-label="Back to notes">
          <ArrowLeft size={17} aria-hidden="true" />
        </button>
        <small>{record.data.folder || 'Documents'}</small>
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
        <button
          type="button"
          className="ghost-button"
          aria-label="Export Markdown"
          title="Download current Markdown, including unsaved edits"
          onClick={() => exportMarkdown(record.title, state.body)}
        >
          <Download size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={onMetadata}
          disabled={state.phase !== 'clean'}
          aria-label="Edit note"
          title="Edit title, metadata and attachments"
        >
          <Pencil size={17} aria-hidden="true" />
        </button>
      </div>
      <h2>{record.title}</h2>
      <div className={styles.tags}>
        {tagsOf(record.data.tags).map((tag) => (
          <button key={tag} type="button" onClick={() => onTag(tag)}>
            #{tag}
          </button>
        ))}
      </div>
      <div className={styles.modes} role="group" aria-label="Document mode">
        {modeLabels.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {['unknown', 'error', 'conflict'].includes(state.phase) && (
        <div className={styles.saveError} role="alert">
          <span>
            {state.phase === 'conflict'
              ? 'The note changed elsewhere. Your local draft is retained.'
              : state.phase === 'unknown'
                ? 'Save not confirmed. Retry uses the original request.'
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
      {attachments && (
        <Attachments
          key={record.id}
          record={record}
          onInsert={insertAttachment}
          writesDisabled={state.phase !== 'clean'}
        />
      )}
      <Backlinks record={record} wiki={wiki} />
      {mode === 'live' && (
        <small className={styles.editorHint}>
          Tables and formulas use Live Preview. External images are not loaded.
        </small>
      )}
    </>
  );
}
