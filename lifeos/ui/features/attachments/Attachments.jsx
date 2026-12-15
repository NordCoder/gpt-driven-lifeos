import { tabHeaders } from '../../shared/api/tab-session.mjs';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Paperclip, Trash2 } from 'lucide-react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { mutationKey } from '../../shared/api/client.mjs';
import { createAttachmentMutations } from './attachment-mutations.mjs';
import { currentAttachmentList, validAttachmentList } from './attachment-list.mjs';

async function request(action, args, file) {
  const headers = { ...tabHeaders(), 'Content-Type': 'application/json', 'X-LifeOS-Client': '1' };
  if (file) {
    headers['Content-Type'] = 'application/octet-stream';
    headers['X-LifeOS-File'] = encodeURIComponent(JSON.stringify(args));
  }
  const result = await fetch('/api/lifeos/v1/attachment_' + action, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: file || JSON.stringify(args),
  });
  if (
    action === 'download' &&
    result.ok &&
    result.headers.get('Content-Type') === 'application/octet-stream'
  )
    return {
      blob: await result.blob(),
      name: decodeURIComponent(
        result.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)$/i)?.[1] ||
          'download',
      ),
    };
  const payload = await result.json();
  if (!result.ok || payload?.status !== 'ok')
    throw Object.assign(new Error(), {
      code: payload?.status === 'error' ? payload.error?.code : undefined,
    });
  return payload;
}
const mutations = createAttachmentMutations({ request });

export function attachmentFileError(file) {
  return !file.size || file.size > 4194304 ? 'Choose a non-empty file up to 4 MiB.' : '';
}

export async function uploadFile(record, file) {
  const { id } = record;
  const state = mutations.snapshot(id);
  if (state.phase === 'unknown') {
    // Only the original File may resume its frozen request.
    if (state.operation.file !== file) return state;
    await mutations.retry(id);
  } else {
    await mutations.start(id, {
      action: 'upload',
      file,
      args: {
        id,
        expected_revision: record.revision,
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        mutation_key: mutationKey(),
      },
    });
  }
  return mutations.snapshot(id);
}

export async function downloadAttachment(id, fileId) {
  const { blob, name } = await request('download', { id, file_id: fileId });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
export function attachmentPending(id) {
  return ['sending', 'unknown'].includes(mutations.snapshot(id).phase);
}

export function useAttachmentPhase(id) {
  return useSyncExternalStore(mutations.subscribe, () => mutations.snapshot(id).phase);
}

export function Attachments({
  record,
  onInsert,
  writesDisabled = false,
  expanded = false,
  insertAtCursor = false,
}) {
  const { id } = record;
  const state = useSyncExternalStore(mutations.subscribe, () => mutations.snapshot(id));
  const [disclosed, setOpen] = useState(['sending', 'unknown', 'rejected'].includes(state.phase));
  const open = expanded || disclosed;
  const [list, setList] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const input = useRef(null);
  const busy = state.phase === 'sending';
  const unknown = state.phase === 'unknown';
  // A result from a previous operation or cursor is never a current list.
  const current = currentAttachmentList(list, { id, state, cursor, attempt });
  let listPhase = current?.phase ?? 'loading';
  if (!open) listPhase = 'closed';
  else if (busy) listPhase = 'waiting';
  const writeBlocked = writesDisabled || busy || unknown || listPhase !== 'ready';
  useEffect(() => {
    if (!open || busy) return;
    let active = true;
    request('list', { id, cursor }).then(
      (result) => {
        if (!active) return;
        const valid = validAttachmentList(id, result);
        setList({ id, state, cursor, attempt, phase: valid ? 'ready' : 'error', result });
      },
      () => {
        if (active) setList({ id, state, cursor, attempt, phase: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [id, open, busy, state, attempt, cursor]);
  function choose(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || writeBlocked) return;
    const issue = attachmentFileError(file);
    if (issue) {
      setError(issue);
      return;
    }
    setError('');
    setCursor(null);
    void uploadFile(record, file);
  }
  return (
    <section
      className="file-links"
      aria-label="Attachments"
      data-attachment-phase={state.phase}
      data-attachment-list-phase={listPhase}
    >
      {!expanded && (
        <button
          type="button"
          className="ghost-button"
          aria-expanded={open}
          onClick={() => {
            setCursor(null);
            setOpen(!open);
            setList(null);
          }}
        >
          <Paperclip size={15} /> Attachments {busy && <Spinner />}
        </button>
      )}
      {open && (
        <>
          <input
            ref={input}
            hidden
            type="file"
            aria-label="Attachment file"
            disabled={writeBlocked}
            onChange={choose}
          />
          <button
            type="button"
            className="ghost-button"
            disabled={writeBlocked}
            onClick={() => input.current.click()}
          >
            Add file
          </button>
          {busy && <p role="status">Saving file change…</p>}
          {unknown && (
            <div role="status">
              <small>File change not confirmed.</small>
              <button
                type="button"
                className="ghost-button"
                disabled={writesDisabled}
                onClick={() => mutations.retry(id)}
              >
                Retry unconfirmed change
              </button>
            </div>
          )}
          {(error || state?.error) && (
            <p role="alert">{error || 'File change rejected: ' + state.error}</p>
          )}
          {listPhase === 'error' && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Retry list
            </button>
          )}
          {listPhase === 'loading' && <Spinner label="Loading files" />}
          {(current?.phase === 'ready' ? current.result.items : []).map((item) => (
            <div key={item.id}>
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  setError('');
                  void downloadAttachment(id, item.id).catch(() => setError('Download failed.'));
                }}
              >
                {item.name}
              </button>
              {onInsert && (
                <button
                  type="button"
                  className="ghost-button"
                  aria-label={(insertAtCursor ? 'Insert link to ' : 'Append link to ') + item.name}
                  disabled={busy || unknown}
                  onClick={() => onInsert(item)}
                >
                  Insert link
                </button>
              )}
              {confirm === item.id ? (
                <>
                  <button
                    type="button"
                    className="danger-button"
                    disabled={writeBlocked}
                    onClick={() => {
                      setConfirm(null);
                      setCursor(null);
                      void mutations.start(id, {
                        action: 'remove',
                        args: {
                          id,
                          file_id: item.id,
                          expected_revision: item.revision,
                          mutation_key: mutationKey(),
                        },
                      });
                    }}
                  >
                    Delete file
                  </button>
                  <button type="button" className="ghost-button" onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="ghost-button"
                  aria-label={'Remove ' + item.name}
                  disabled={writeBlocked}
                  onClick={() => setConfirm(item.id)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
          {cursor && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                setList(null);
                setCursor(null);
              }}
            >
              First files
            </button>
          )}
          {listPhase === 'ready' && current.result.next_cursor && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                setList(null);
                setCursor(current.result.next_cursor);
              }}
            >
              More files
            </button>
          )}
        </>
      )}
    </section>
  );
}
