import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Paperclip, Trash2 } from 'lucide-react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { mutationKey } from '../../shared/api/client.mjs';

// Pending File handles live only in this tab. The same operation can be
// reconciled after closing an editor or switching to a different record.
const pending = new Map();
const listeners = new Set();
function subscribe(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
function publish(id, value) {
  if (value) pending.set(id, value);
  else pending.delete(id);
  listeners.forEach((callback) => callback());
}
async function request(action, args, file) {
  const headers = { 'Content-Type': 'application/json', 'X-LifeOS-Client': '1' };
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
  if (!result.ok || payload.status !== 'ok')
    throw Object.assign(new Error(), { code: payload.error?.code });
  return payload;
}
async function send(id, operation) {
  if (pending.get(id)?.busy) return;
  publish(id, { busy: true });
  try {
    if (operation.file && !operation.args.sha256) {
      const bytes = await operation.file.arrayBuffer();
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      operation = {
        ...operation,
        args: {
          ...operation.args,
          sha256: Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join(''),
        },
      };
    }
    const response = await request(operation.action, operation.args, operation.file);
    if (!response.id) throw new Error();
    publish(id, null);
  } catch (error) {
    if (
      [
        'INVALID_ARGUMENT',
        'LIMIT_EXCEEDED',
        'INVALID_REFERENCE',
        'REVISION_CONFLICT',
        'INVALID_STATE',
        'NOT_FOUND',
        'IDEMPOTENCY_CONFLICT',
        'NOT_CONFIGURED',
      ].includes(error.code)
    ) {
      publish(id, { error: error.code });
    } else publish(id, { retry: operation });
  }
}
export async function downloadAttachment(id, fileId) {
  const { blob, name } = await request('download', { id, file_id: fileId });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
export function Attachments({ record, onInsert, writesDisabled = false }) {
  const { id } = record;
  const state = useSyncExternalStore(subscribe, () => pending.get(id));
  const [open, setOpen] = useState(Boolean(state));
  const [list, setList] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const input = useRef(null);
  const writeBlocked = writesDisabled || Boolean(state?.busy || state?.retry);
  useEffect(() => {
    if (!open || state?.busy) return;
    let active = true;
    request('list', { id, cursor }).then(
      (result) => {
        if (active) setList(result);
      },
      () => {
        if (active) setList({ error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [id, open, state, attempt, cursor]);
  function choose(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || writesDisabled || pending.get(id)?.busy || pending.get(id)?.retry) return;
    if (!file.size || file.size > 4194304) {
      setError('Choose a non-empty file up to 4 MiB.');
      return;
    }
    setError('');
    setCursor(null);
    void send(id, {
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
  return (
    <section className="file-links" aria-label="Attachments">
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
        <Paperclip size={15} /> Attachments {state?.busy && <Spinner />}
      </button>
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
          {state?.retry && (
            <div role="status">
              <small>File change not confirmed.</small>
              <button
                type="button"
                className="ghost-button"
                disabled={writesDisabled}
                onClick={() => send(id, state.retry)}
              >
                Retry unconfirmed change
              </button>
            </div>
          )}
          {(error || state?.error) && (
            <p role="alert">{error || 'File change rejected: ' + state.error}</p>
          )}
          {list?.error && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Retry list
            </button>
          )}
          {!list && !state?.busy && <Spinner />}
          {list?.items?.map((item) => (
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
                  aria-label={'Append link to ' + item.name}
                  disabled={Boolean(state?.busy || state?.retry)}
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
                      void send(id, {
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
          {list?.next_cursor && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                setList(null);
                setCursor(list.next_cursor);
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
