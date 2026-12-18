import React, { useState, useSyncExternalStore } from 'react';
import { CalendarDays, Folder, Tags } from 'lucide-react';
import { NativeParameter } from '../record-editor/Parameters.jsx';
import { resolveEditorContext } from '../record-editor/record-context.mjs';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { pathWithin, validFolder, validTags } from '../../../domain/journal.mjs';
import { calendarBounds } from '../../config.mjs';
import styles from './NotesWorkspace.module.css';

export function PendingNoteCreation({ creation, active, inNotes }) {
  const state = useSyncExternalStore(creation.subscribe, creation.getSnapshot);
  if (inNotes && state.phase === 'saving') return null;
  if (!['saving', 'unknown'].includes(state.phase) || state.scope === active) return null;
  return (
    <div className="warning" role="status">
      <span>{state.phase === 'saving' ? 'Creating note…' : 'Note creation not confirmed.'}</span>
      {state.phase === 'unknown' && (
        <button type="button" onClick={() => void creation.retry()}>
          Retry note creation
        </button>
      )}
    </div>
  );
}

export function NewNoteForm({
  creation,
  locks,
  blocked,
  scope,
  owner,
  areaId,
  folder,
  tag,
  onCancel,
}) {
  const state = useSyncExternalStore(creation.subscribe, creation.getSnapshot);
  const own = state.scope === scope;
  const locked = own && ['saving', 'unknown'].includes(state.phase);
  const [title, setTitle] = useState(own ? state.args?.title || '' : '');
  const [path, setPath] = useState(own ? state.args?.data?.folder || folder : folder);
  const [tags, setTags] = useState(own ? state.args?.data?.tags || tag : tag);
  const [validation, setValidation] = useState('');
  const [date, setDate] = useState(() =>
    own && state.args?.data?.date ? state.args.data.date : calendarBounds(new Date()).today,
  );
  const diary = scope === 'journal';
  function submit(event) {
    event.preventDefault();
    if (locked) {
      if (state.phase === 'unknown') void creation.retry();
      return;
    }
    if (blocked) return;
    if (!title.trim() || (diary && !date) || (path && !validFolder(path)) || !validTags(tags)) {
      setValidation('Enter a title and valid folder path and tags.');
      return;
    }
    const privacy = locks.find((lock) => pathWithin(path, lock.path));
    if (privacy?.locked) {
      setValidation('Unlock this folder before adding a note.');
      return;
    }
    setValidation('');
    const { defaults } = resolveEditorContext({
      kind: 'JournalEntry',
      active: scope,
      selectedNoteOwner: owner,
      noteAreaId: areaId,
      defaults: {
        data: {
          ...(diary ? { date } : {}),
          ...(path ? { folder: path } : {}),
          ...(tags ? { tags } : {}),
        },
      },
    });
    void creation.start(
      scope,
      { ...defaults, title: title.trim() },
      { privateNote: Boolean(privacy) },
    );
  }
  return (
    <form className={styles.createForm} aria-label="New document" onSubmit={submit}>
      <h2 className="sr-only">New note</h2>
      <label className="composer-title">
        <span className="sr-only">Title</span>
        <input
          autoFocus
          placeholder="Note title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={300}
          disabled={locked}
          required
        />
      </label>
      <div className="parameter-strip">
        {' '}
        {diary && (
          <NativeParameter icon={CalendarDays} label="Date" value={date}>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={locked}
              required
            />
          </NativeParameter>
        )}
        <NativeParameter icon={Folder} label="Folder" value={path}>
          <input
            placeholder="No folder"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            maxLength={240}
            disabled={locked}
          />
        </NativeParameter>
        <NativeParameter icon={Tags} label="Tags" value={tags}>
          <input
            placeholder="Separate with commas"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            maxLength={500}
            disabled={locked}
          />
        </NativeParameter>
      </div>{' '}
      {blocked && !locked && <p role="status">Resolve the folder change before creating a note.</p>}
      {(validation || (own && state.error)) && (
        <p role="alert">
          {validation ||
            (state.phase === 'unknown'
              ? state.privateNote
                ? 'Not confirmed. Retry before reloading. Protected drafts stay in memory only.'
                : 'Creation not confirmed. Retry uses the original request.'
              : state.error)}
        </p>
      )}
      <div className={styles.toolbar}>
        <button type="button" className="cancel" disabled={locked} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="add"
          disabled={
            state.phase === 'saving' || (!own && state.phase === 'unknown') || (blocked && !locked)
          }
        >
          {state.phase === 'saving' ? (
            <Spinner label="Creating note" />
          ) : own && state.phase === 'unknown' ? (
            'Retry request'
          ) : (
            'Create note'
          )}
        </button>
      </div>
    </form>
  );
}
