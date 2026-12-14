import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, expectError, count } from './test-fixture.mjs';
import { dispatchReminders, reminderWindow } from './application/reminders.mjs';
import { listAreaArgs, listRoute, taskLists, reminders } from './domain/task-lists.mjs';
import { normalizeRoute } from './ui/app/navigation.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';
import { getSectionScope } from './ui/features/task-sections/section-actions.mjs';
import { createWorkspacePrefetch } from './ui/app/model/workspace-prefetch.mjs';
import { selectInbox } from './ui/pages/inbox/inbox-model.mjs';
import { withLifeOSUI } from './ui/http.mjs';

const endpoint = 'https://web.push.apple.com/synthetic-subscription-1234567';
async function environment() {
  const f = fixture();
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  Object.assign(f.env, {
    LIFEOS_UI_ENABLED: '1',
    LIFEOS_PUSH_ENABLED: '1',
    LIFEOS_VAPID_SUBJECT: 'mailto:owner@example.invalid',
    LIFEOS_VAPID_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
  });
  return { ...f, pair };
}
test('Week paints from the shared Task source, applies receipts and invalidates without an extra preload', async () => {
  const reads = [];
  const cache = createWorkspacePrefetch({
    list: async ({ kind }) => {
      reads.push(kind);
      return { items: kind === 'Task' ? [{ id: 'one', kind, revision: 1 }] : [], partial: true };
    },
  });
  await cache.warm();
  assert.deepEqual(cache.snapshot('week'), cache.snapshot('inbox'));
  assert.deepEqual(cache.snapshot('week').pendingKinds, []);
  assert.equal(cache.snapshot('week').partial.Task, true);
  cache.invalidate([{ kind: 'Task', id: 'one', revision: 2 }]);
  assert.equal(cache.snapshot('week').records.Task[0].revision, 2);
  await cache.warm();
  assert.equal(reads.filter((k) => k === 'Task').length, 1);
  cache.invalidate();
  assert.equal(cache.snapshot('week'), null);
});
test('list shortcuts are isolated area queries with stable membership and scoped sections', async () => {
  const f = fixture();
  const tasks = [];
  for (const list of taskLists) {
    const active = normalizeRoute('#' + list.key);
    assert.equal(active, listRoute(list));
    const query = () =>
      queryView(active, {
        list: async (args) => {
          const result = await f.call('list', { ...args, full: true });
          assert.equal(result.status, 'ok');
          return { items: result.items, partial: !!result.next_cursor };
        },
      });
    assert.deepEqual((await query()).records.Task, []);
    const before = count(f, 'lifeos_records');
    const area = await f.call('create', listAreaArgs(list));
    assert.equal(area.record.id, list.id);
    assert.equal((await f.call('create', listAreaArgs(list))).replayed, true);
    assert.equal(count(f, 'lifeos_records'), before + 1);
    const section = await f.create('Section', 'This week', getSectionScope(active));
    const { defaults } = resolveEditorContext({ kind: 'Task', active });
    assert.equal(defaults.area_id, list.id);
    const task = await f.create('Task', 'Example', { section_id: section.id }, defaults);
    tasks.push(task);
    assert.deepEqual(
      (await query()).records.Task.map((row) => row.id),
      [task.id],
    );
    if (list !== reminders)
      expectError(
        await f.call('update', {
          id: tasks[0].id,
          expected_revision: 1,
          data: { section_id: section.id },
          mutation_key: f.mutation(),
        }),
        'INVALID_REFERENCE',
      );
  }
  assert.equal(selectInbox({ Task: tasks }).total, 0);
});
test('push endpoints and worker assets are private, fail closed and reject non-provider URLs', async () => {
  const f = await environment();
  for (const path of ['manifest.webmanifest', 'reminder-worker.js', 'icon.svg']) {
    const worker = withLifeOSUI(f.worker);
    const req = (owner) =>
      new Request('https://local.invalid/lifeos/' + path, {
        headers: { 'oai-authenticated-user-id': owner },
      });
    assert.equal((await worker.fetch(req('other'), f.env)).status, 401);
    assert.equal((await worker.fetch(req('synthetic-owner'), f.env)).status, 200);
  }
  expectError(
    await f.call(
      'reminder_subscribe',
      { endpoint },
      { headers: { origin: 'https://other.invalid' } },
    ),
    'ACCESS_DENIED',
  );
  expectError(
    await f.call(
      'reminder_subscribe',
      { endpoint },
      { headers: { 'oai-authenticated-user-id': 'other' } },
    ),
    'AUTH_REQUIRED',
  );
  for (const url of [
    'http://web.push.apple.com/1234567890123456',
    endpoint + '?redirect=x',
    'https://web.push.apple.com.invalid/1234567890123456',
    'https://example.com@web.push.apple.com/1234567890123456',
    'https://localhost/1234567890123456',
  ]) {
    expectError(await f.call('reminder_subscribe', { endpoint: url }), 'INVALID_ARGUMENT');
  }
  f.env.LIFEOS_PUSH_ENABLED = '0';
  expectError(await f.call('reminder_subscribe', { endpoint }), 'NOT_CONFIGURED');
  assert.equal(count(f, 'lifeos_push_devices'), 0);
  assert.equal((await f.call('reminder_status')).publicKey, null);
});
test('only active, explicitly timed reminders qualify; delivery is coalesced, signed and private', async () => {
  const f = await environment();
  await dispatchReminders(f.env);
  for (const list of taskLists) await f.call('create', listAreaArgs(list));
  for (let i = 0; i < 2; i++)
    assert.equal((await f.call('reminder_subscribe', { endpoint })).registered, true);
  assert.equal(count(f, 'lifeos_push_devices'), 1);
  assert.equal((await f.call('reminder_status', { endpoint })).registered, true);
  const device = f.sqlite.prepare('SELECT * FROM lifeos_push_devices').get();
  assert.ok(!JSON.stringify(device).includes(endpoint));
  const due = device.last_due + 65;
  const at = (s) => new Date(s * 1000).toISOString();
  const timed = { scheduled_at: at(due), scheduled_has_time: true };
  const area = { area_id: reminders.id };
  await f.create('Task', 'Date only', { ...timed, scheduled_has_time: false }, area);
  await f.create('Task', 'Other list', timed, { area_id: taskLists[1].id });
  for (const status of ['done', 'completed', 'cancelled'])
    await f.create('Task', 'Closed', { ...timed, status }, area);
  const deleted = await f.create('Task', 'Archived', timed, area);
  await f.call('archive', { id: deleted.id, expected_revision: 1, mutation_key: f.mutation() });
  assert.equal((await reminderWindow(f.env.TELEGRAM_COORDINATOR, due)).due, null);
  await f.create('Task', 'Private title', timed, area);
  await f.create('Task', 'Same second', timed, area);
  assert.equal((await reminderWindow(f.env.TELEGRAM_COORDINATOR, due - 1)).upcoming, due);
  const sent = [];
  const send = async (url, init) => {
    sent.push({ url, init });
    return new Response(null, { status: 201 });
  };
  await dispatchReminders(f.env, due - 1, send);
  assert.equal(sent.length, 0);
  await Promise.all([dispatchReminders(f.env, due, send), dispatchReminders(f.env, due, send)]);
  await dispatchReminders(f.env, due + 1, send);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, endpoint);
  const { init } = sent[0];
  assert.equal(init.redirect, 'manual');
  assert.equal(init.body, undefined);
  assert.ok(!JSON.stringify(init).includes('Private title'));
  const [header, body, sig] = init.headers.Authorization.match(/t=([^,]+)/)[1].split('.');
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      f.pair.publicKey,
      Buffer.from(sig, 'base64url'),
      Buffer.from(header + '.' + body),
    ),
    true,
  );
  await f.create('Task', 'Next', { ...timed, scheduled_at: at(due + 10) }, area);
  await dispatchReminders(f.env, due + 10, async () => new Response(null, { status: 410 }));
  assert.equal(count(f, 'lifeos_push_devices'), 0);
  assert.equal((await f.call('reminder_unsubscribe', { endpoint })).registered, false);
});

test('redirects never forward the VAPID token and only explicit transient refusals retry', async () => {
  const f = await environment();
  await f.call('create', listAreaArgs(reminders));
  await dispatchReminders(f.env);
  await f.call('reminder_subscribe', { endpoint });
  const due = Math.floor(Date.now() / 1000) + 60;
  const task = (s) =>
    f.create(
      'Task',
      'Timed',
      { scheduled_at: new Date(s * 1000).toISOString(), scheduled_has_time: true },
      { area_id: reminders.id },
    );
  await task(due);
  let attempts = 0;
  const send = async (url, init) => {
    attempts++;
    assert.equal(url, endpoint);
    assert.equal(init.redirect, 'manual');
    return attempts === 1
      ? new Response(null, { status: 503 })
      : Response.redirect('https://example.invalid');
  };
  await assert.rejects(dispatchReminders(f.env, due, send), /delivery incomplete/);
  await assert.rejects(dispatchReminders(f.env, due + 1, send), /delivery incomplete/);
  await dispatchReminders(f.env, due + 2, send);
  assert.equal(attempts, 2);
  await task(due + 3);
  await assert.rejects(
    dispatchReminders(f.env, due + 3, async () => {
      throw Error('Dropped response');
    }),
    /delivery incomplete/,
  );
  await dispatchReminders(f.env, due + 4, send);
  assert.equal(attempts, 2);
});

test('push enrollment requires a recent authorized tick for this owner and key, revocation stays available', async () => {
  const f = await environment();
  const status = () => f.call('reminder_status', { endpoint });
  const now = Math.floor(Date.now() / 1000);
  await dispatchReminders({ ...f.env, TELEGRAM_SITES_INGRESS: 'off' }, now);
  assert.equal(count(f, 'lifeos_reminder_timer'), 0);
  assert.equal((await status()).publicKey, null);
  expectError(await f.call('reminder_subscribe', { endpoint }), 'NOT_CONFIGURED');
  await dispatchReminders(f.env, now - 240);
  assert.equal((await status()).publicKey, null);
  await dispatchReminders(f.env, now);
  await dispatchReminders(f.env, now - 320);
  assert.equal((await status()).publicKey.length, 87);
  assert.equal((await f.call('reminder_subscribe', { endpoint })).registered, true);
  const alternate = await environment();
  await dispatchReminders({ ...f.env, LIFEOS_VAPID_JWK: alternate.env.LIFEOS_VAPID_JWK }, now);
  assert.equal((await status()).publicKey, null);
  await dispatchReminders({ ...f.env, TELEGRAM_OWNER_ID: 'other' }, now);
  assert.equal((await status()).publicKey, null);
  assert.equal((await status()).registered, true);
  f.env.LIFEOS_PUSH_ENABLED = '0';
  assert.equal((await f.call('reminder_unsubscribe', { endpoint })).registered, false);
  assert.equal((await status()).registered, false);
});

test('Apple VAPID authorization is shared across devices and overlapping ticks, sealed at rest and rotated hourly', async () => {
  const f = await environment();
  await dispatchReminders(f.env);
  await f.call('create', listAreaArgs(reminders));
  for (const url of [
    endpoint,
    endpoint + '-other',
    'https://fcm.googleapis.com/synthetic-device-test',
  ]) {
    assert.equal((await f.call('reminder_subscribe', { endpoint: url })).registered, true);
  }
  const start = Math.floor(Date.now() / 1000) + 5;
  const apple = [],
    google = [];
  const send = async (url, init) => {
    const auth = init.headers.Authorization;
    (url.startsWith('https://web.push.apple.com/') ? apple : google).push(auth);
    return new Response(null, { status: 201 });
  };
  for (const delay of [0, 60, 3599, 3600]) {
    const due = start + delay;
    await f.create(
      'Task',
      'Timed',
      { scheduled_at: new Date(due * 1000).toISOString(), scheduled_has_time: true },
      { area_id: reminders.id },
    );
    await Promise.all([dispatchReminders(f.env, due, send), dispatchReminders(f.env, due, send)]);
    const stored = f.sqlite.prepare('SELECT * FROM lifeos_reminder_timer').get();
    assert.equal(stored.apple_issued_at, delay < 3600 ? start : due);
    assert.ok(stored.sealed_apple_auth && !JSON.stringify(stored).includes('vapid t='));
  }
  assert.equal(apple.length, 8);
  assert.equal(google.length, 4);
  assert.ok(apple.slice(0, 6).every((value) => value === apple[0]));
  assert.ok(apple[6] !== apple[0] && apple[6] === apple[7]);
  for (const value of google) {
    const payload = JSON.parse(Buffer.from(value.split('.')[1], 'base64url'));
    assert.equal(payload.aud, 'https://fcm.googleapis.com');
  }
});
