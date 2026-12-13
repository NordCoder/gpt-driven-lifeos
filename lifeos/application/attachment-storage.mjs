// Local adapter only. Pass owner-authorized D1 rows, never raw request metadata.
// Verify the complete bounded object before exposing bytes to storage or a caller.
import { bytes, fail, id, integer, string } from '../schema.mjs';

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

function fileKey(row, state) {
  if (row?.state !== state) throw fail('INVALID_STATE', 'state');
  return 'lifeos/attachments/v1/' + id(row.id);
}

export function validateMetadata(row) {
  integer(row.size, 'size', 1, MAX_ATTACHMENT_BYTES);
  if (typeof row.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(row.sha256))
    throw fail('INVALID_ARGUMENT', 'sha256');
  const name = string(row.name, 'name', 200);
  if (
    name !== name.trim() ||
    !name.isWellFormed() ||
    bytes(name) > 200 ||
    /^[. ]|[. ]$/u.test(name) ||
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>:"/\\|?*]/u.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)
  )
    throw fail('INVALID_ARGUMENT', 'name');
}

async function verifiedBytes(body, { size, sha256 }) {
  if (!body?.getReader) throw fail('INVALID_ARGUMENT', 'body');
  const reader = body.getReader();
  const data = new Uint8Array(size);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array) || length + value.length > size)
        throw fail('INVALID_ARGUMENT', 'size');
      data.set(value, length);
      length += value.length;
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (length !== size) throw fail('INVALID_ARGUMENT', 'size');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== sha256) throw fail('INVALID_ARGUMENT', 'sha256');
  return data;
}

async function readVerified(bucket, key, row) {
  const object = await bucket.get(key);
  if (!object) throw fail('NOT_FOUND');
  if (object.size !== row.size) {
    await object.body.cancel().catch(() => {});
    throw fail('INVALID_STATE', 'size');
  }
  return verifiedBytes(object.body, row);
}

export async function uploadAttachment(bucket, row, body) {
  const key = fileKey(row, 'pending');
  validateMetadata(row);
  const bytes = await verifiedBytes(body, row);
  const result = await bucket.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: '*' },
    sha256: row.sha256,
  });
  // Conditional create may lose a race or follow a lost receipt. Never overwrite.
  if (result === null) await readVerified(bucket, key, row);
  else if (!result || result.size !== row.size) throw fail('OUTCOME_UNKNOWN');
  return { id: row.id, size: row.size, sha256: row.sha256 };
}

export async function downloadAttachment(bucket, row) {
  const key = fileKey(row, 'ready');
  validateMetadata(row);
  const bytes = await readVerified(bucket, key, row);
  const name = encodeURIComponent(row.name).replace(
    /['()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  return new Response(bytes, {
    headers: {
      'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${name}`,
      'Content-Length': String(bytes.length),
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}

export async function deleteAttachment(bucket, row) {
  await bucket.delete(fileKey(row, 'deleting'));
}
