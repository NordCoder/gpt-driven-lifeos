import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAttachmentFaults } from '../scripts/attachment-browser-faults.mjs';

const id = 'los_' + '1'.repeat(32);
const fileId = 'los_' + '2'.repeat(32);
const origin = 'http://127.0.0.1:1234';

test('fixture drops only a successful receipt and observes original upload and removal bytes', async () => {
  for (const operation of ['upload', 'remove']) {
    const faults = createAttachmentFaults();
    const control = (action, extra = {}) =>
      faults.control(
        new Request(origin + '/__test/attachment-faults', { method: 'POST' }),
        Buffer.from(JSON.stringify({ action, ...extra })),
      ).json();
    await control('arm', { operation, id });
    const args = { id, file_id: fileId, mutation_key: 'fixture_key', expected_revision: 1 };
    const metadata = JSON.stringify(args);
    const bytes = Buffer.from(operation === 'upload' ? 'binary synthetic payload' : metadata);
    const request = new Request(origin + '/api/lifeos/v1/attachment_' + operation, {
      method: 'POST',
      headers: { 'X-LifeOS-File': encodeURIComponent(metadata) },
      body: bytes,
    });
    const failed = await faults.observe(
      request,
      bytes,
      Response.json({ status: 'error', error: { code: 'INVALID_ARGUMENT' } }, { status: 400 }),
    );
    assert.equal(failed.status, 400);
    assert.equal((await control('report')).lost, false);
    const saved = { status: 'ok', id: fileId, revision: 2 };
    const lost = await faults.observe(request, bytes, Response.json(saved));
    assert.deepEqual(await lost.json(), { unexpected: true });
    const replay = { ...saved, replayed: true };
    const confirmed = await faults.observe(request, bytes, Response.json(replay));
    assert.deepEqual(await confirmed.json(), replay);
    const report = await control('report');
    assert.equal(report.lost, true);
    assert.equal(report.attempts.length, 3);
    assert.deepEqual(report.attempts[1].receipt, saved);
    assert.deepEqual(report.attempts[2].receipt, replay);
    assert.ok(report.attempts.every((item) => item.sha256 === createHash('sha256').update(bytes).digest('hex')));
    assert.ok(report.attempts.every((item) => item.metadata === (operation === 'upload' ? encodeURIComponent(metadata) : metadata)));
    assert.deepEqual(await control('clear'), {});
  }
});
