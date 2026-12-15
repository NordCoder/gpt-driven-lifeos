// Test fixture only. Faults are injected after the real worker returns a
// successful receipt, without replacing browser fetch or intercepting File bodies.
import { createHash } from 'node:crypto';

const CONTROL = '/__test/attachment-faults';

export function createAttachmentFaults() {
  let scenario = null;

  function control(request, bytes) {
    if (new URL(request.url).pathname !== CONTROL) return null;
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const args = JSON.parse(bytes.toString('utf8'));
    if (args.action === 'arm') {
      if (!['upload', 'remove'].includes(args.operation) || !/^los_[a-f0-9]{32}$/.test(args.id))
        return Response.json({ error: 'invalid scenario' }, { status: 400 });
      scenario = { operation: args.operation, id: args.id, loseAt: args.loseAt ?? 1, attempts: [], lost: false };
    } else if (args.action === 'clear') {
      scenario = null;
    } else if (args.action !== 'report') {
      return Response.json({ error: 'invalid action' }, { status: 400 });
    }
    return Response.json(scenario || {});
  }

  async function observe(request, bytes, result) {
    const current = scenario;
    if (!current || new URL(request.url).pathname !== '/api/lifeos/v1/attachment_' + current.operation)
      return result;
    const metadata = current.operation === 'upload' ? request.headers.get('X-LifeOS-File') : bytes.toString('utf8');
    const args = JSON.parse(current.operation === 'upload' ? decodeURIComponent(metadata) : metadata);
    if (args.id !== current.id) return result;
    const receipt = await result.clone().json();
    current.attempts.push({
      metadata,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      http: result.status,
      receipt,
    });
    if (current.lost || current.attempts.length < current.loseAt || !result.ok || receipt.status !== 'ok') return result;
    current.lost = true;
    const headers = new Headers(result.headers);
    headers.delete('content-length');
    return Response.json({ unexpected: true }, { status: result.status, headers });
  }

  return { control, observe };
}
