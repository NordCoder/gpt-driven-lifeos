import { encode, sha256 } from '../../../domain/note-bytes.mjs';
import {
  MAX_NOTE_BODY_BYTES,
  NOTE_CHUNK_BYTES,
  NOTE_WEB_CHUNK_BYTES,
} from '../../../domain/note-limits.mjs';
import { api, LifeOSApiError } from '../../shared/api/client.mjs';
import { noteSpaceRoute } from './notes-routes.mjs';

// Both operands are confirmed records. This is only for a metadata receipt in
// the open workspace. A new document load still requires an authorized window.
export function retainConfirmedBody(record, previous) {
  if (
    record?.kind !== 'JournalEntry' ||
    !record.body_omitted ||
    record.archived_at ||
    record.data?.body !== undefined ||
    previous?.kind !== 'JournalEntry' ||
    previous.archived_at ||
    previous.body_omitted ||
    previous.id !== record.id ||
    previous.revision > record.revision ||
    typeof previous.data?.body !== 'string' ||
    previous.body_bytes !== record.body_bytes ||
    !Number.isSafeInteger(record.body_bytes) ||
    previous.body_sha256 !== record.body_sha256 ||
    !/^[a-f0-9]{64}$/.test(record.body_sha256) ||
    previous.data.folder !== record.data?.folder ||
    noteSpaceRoute(record) !== noteSpaceRoute(previous)
  )
    return null;
  return { ...record, body_omitted: false, data: { ...record.data, body: previous.data.body } };
}

function unavailable() {
  throw new LifeOSApiError('NOTE_UNAVAILABLE');
}

// Never put partial text into record.data or pass it to the draft registry.
export async function readDocument(
  { record, note_chunk: first },
  { request = api, isCurrent = () => true, onPreview, previous } = {},
) {
  const { id, revision, body_bytes: total, body_sha256: hash } = record;
  if (!isCurrent() || record.kind !== 'JournalEntry' || record.archived_at) unavailable();
  if (!first) {
    if (record.body_omitted || typeof record.data?.body !== 'string') unavailable();
    onPreview?.(record, record.data.body);
    return record;
  }
  if (
    !record.body_omitted ||
    record.data?.body !== undefined ||
    !Number.isSafeInteger(total) ||
    total < 1 ||
    total > MAX_NOTE_BODY_BYTES ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !/^[a-f0-9]{64}$/.test(hash)
  )
    unavailable();

  const pieces = [];
  let offset = 0;
  let page = first;
  for (;;) {
    if (
      !isCurrent() ||
      page?.id !== id ||
      page.revision !== revision ||
      page.body_bytes !== total ||
      page.body_sha256 !== hash ||
      page.offset_bytes !== offset ||
      typeof page.text !== 'string' ||
      !page.text
    )
      unavailable();
    const length = encode(page.text).length;
    const limit = offset ? NOTE_WEB_CHUNK_BYTES : NOTE_CHUNK_BYTES;
    offset += length;
    if (length > limit || offset > total || page.eof !== (offset === total)) unavailable();
    pieces.push(page.text);
    if (page.eof) {
      if (page.next_cursor !== null) unavailable();
      break;
    }
    const cursor = page.next_cursor;
    // The server only shortens a window at a UTF-8 boundary (up to three bytes).
    if (length < limit - 3 || typeof cursor !== 'string' || !cursor || cursor.length > 100)
      unavailable();
    if (page === first) {
      onPreview?.(record, page.text);
      // The authorized opening response proves which bytes are still current.
      // A refresh can reuse the last confirmed body, never an editor draft.
      if (
        previous?.id === id &&
        previous.body_sha256 === hash &&
        typeof previous.data?.body === 'string' &&
        previous.data.body.startsWith(page.text)
      ) {
        const cached = encode(previous.data.body);
        if (cached.length === total && (await sha256(cached)) === hash && isCurrent())
          return {
            ...record,
            body_omitted: false,
            data: { ...record.data, body: previous.data.body },
          };
      }
    }
    if (!isCurrent()) unavailable();
    page = await request('note_read', { id, revision, cursor, current: true });
  }
  const body = pieces.join('');
  const bytes = encode(body);
  if (bytes.length !== total || (await sha256(bytes)) !== hash)
    throw new LifeOSApiError('HASH_MISMATCH');
  if (!isCurrent()) unavailable();
  return { ...record, body_omitted: false, data: { ...record.data, body } };
}
