import { habitReminderWindow } from '../domain/habit.mjs';
import { reminders } from '../domain/task-lists.mjs';
import { all, binding, first, run } from '../persistence/d1.mjs';
import { digest } from '../persistence/identity.mjs';
import { fail, only } from '../schema.mjs';

export const reminderOperations = ['reminder_status', 'reminder_subscribe', 'reminder_unsubscribe'];
const allowedHosts = new Set([
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
]);
const encode = (value) => new TextEncoder().encode(value);
const base64 = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const decode = (value) =>
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const segment = (obj) => base64(encode(JSON.stringify(obj)));
const seconds = () => Math.floor(Date.now() / 1000);
// A key alone cannot tell whether this deployment actually runs scheduled events.
const tickGraceSeconds = 180;
const timerIdentity = (env, config) =>
  digest(['reminder-timer', env.TELEGRAM_OWNER_ID, config.publicKey, config.subject]);
const ownerHash = (env) => digest(['reminders', env.TELEGRAM_OWNER_ID]);

function checkEndpoint(value) {
  let url;
  try {
    if (typeof value === 'string' && value.length < 2048) url = new URL(value);
  } catch {}
  if (
    !url ||
    url.protocol !== 'https:' ||
    !allowedHosts.has(url.host) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    url.pathname.length < 16 ||
    url.href !== value
  )
    throw fail('INVALID_ARGUMENT', 'endpoint');
  return url.origin;
}

// Timed tasks and habit schedules share one private alert. This covers
// simultaneous reminders. Relative dates and deadlines do not imply a time.
export async function reminderWindow(db, now = seconds()) {
  const row = await first(
    db,
    `SELECT
    max(CASE WHEN due<=? THEN due END) AS due,
    min(CASE WHEN due>? THEN due END) AS upcoming
    FROM (SELECT unixepoch(json_extract(data_json,'$.scheduled_at')) AS due
      FROM lifeos_records WHERE kind='Task' AND area_id=? AND archived_at IS NULL
      AND json_extract(data_json,'$.scheduled_has_time')=1
      AND unixepoch(json_extract(data_json,'$.scheduled_at')) > ?
      AND lower(coalesce(json_extract(data_json,'$.status'),'')) NOT IN ('done','completed','cancelled')
      AND EXISTS(SELECT 1 FROM lifeos_records WHERE id=? AND kind='Area' AND archived_at IS NULL))`,
    [now, now, reminders.id, now - 900, reminders.id],
  );
  const rows = await all(db, `SELECT json_extract(data_json,'$.habit') AS habit FROM lifeos_records
    WHERE kind='Routine' AND archived_at IS NULL AND json_extract(data_json,'$.status')='active'
    AND json_type(data_json,'$.habit.reminder')='object'`);
  return habitReminderWindow(rows.map((item) => JSON.parse(item.habit)), now, row);
}

async function pushConfig(env) {
  if (env.LIFEOS_PUSH_ENABLED !== '1') return null;
  try {
    const jwk = JSON.parse(env.LIFEOS_VAPID_JWK);
    if (
      !/^mailto:[^\s@]+@[^\s@]+$/.test(env.LIFEOS_VAPID_SUBJECT) ||
      jwk.kty !== 'EC' ||
      jwk.crv !== 'P-256' ||
      [jwk.x, jwk.y, jwk.d].some((v) => typeof v !== 'string' || decode(v).length !== 32)
    )
      return null;
    const signer = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
    const publicKey = base64([4, ...decode(jwk.x), ...decode(jwk.y)]);
    const material = await crypto.subtle.importKey('raw', decode(jwk.d), 'HKDF', false, [
      'deriveKey',
    ]);
    const storageKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: encode('lifeos-push-v1'), info: encode('endpoint') },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    return { publicKey, signer, storageKey, subject: env.LIFEOS_VAPID_SUBJECT };
  } catch {
    return null;
  }
}

export async function reminderOperation(db, env, operation, args) {
  if (env.LIFEOS_UI_ENABLED !== '1') throw fail('NOT_CONFIGURED');
  only(args, ['endpoint']);
  const status = operation === 'reminder_status';
  if (!status || args.endpoint !== undefined) checkEndpoint(args.endpoint);
  const config = operation === 'reminder_unsubscribe' ? null : await pushConfig(env);
  const now = seconds();
  const running =
    config &&
    (await first(
      db,
      'SELECT 1 FROM lifeos_reminder_timer WHERE id=1 AND identity_hash=? AND last_tick BETWEEN ? AND ?',
      [await timerIdentity(env, config), now - tickGraceSeconds, now],
    ));
  const publicKey = running ? config.publicKey : null;
  if (status && args.endpoint === undefined)
    return { value: { ...(await reminderWindow(db, now)), publicKey } };
  const owner = await ownerHash(env);
  const id = await digest([owner, args.endpoint]);
  if (status) {
    const current = await first(
      db,
      'SELECT id FROM lifeos_push_devices WHERE owner_hash=? AND id=?',
      [owner, id],
    );
    return {
      value: {
        ...(await reminderWindow(db, now)),
        // Preserve the ability to revoke an existing device during a timer outage.
        registered: Boolean(current),
        publicKey,
      },
    };
  }
  if (operation === 'reminder_unsubscribe') {
    await run(db, 'DELETE FROM lifeos_push_devices WHERE owner_hash=? AND id=?', [owner, id]);
    return { value: { registered: false } };
  }
  if (!running || operation !== 'reminder_subscribe') throw fail('NOT_CONFIGURED');
  const sealed = await seal(config, id, args.endpoint);
  await run(
    db,
    `INSERT INTO lifeos_push_devices(id,owner_hash,sealed_endpoint,last_due)
    SELECT ?,?,?,? WHERE (SELECT count(*) FROM lifeos_push_devices WHERE owner_hash=?)<16
      OR EXISTS(SELECT 1 FROM lifeos_push_devices WHERE id=?)
    ON CONFLICT(id) DO UPDATE SET sealed_endpoint=excluded.sealed_endpoint`,
    [id, owner, sealed, seconds(), owner, id],
  );
  if (!(await first(db, 'SELECT id FROM lifeos_push_devices WHERE id=?', [id])))
    throw fail('LIMIT_EXCEEDED');
  return { value: { registered: true } };
}

async function seal(config, context, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encode(context) },
    config.storageKey,
    encode(value),
  );
  return base64(iv) + '.' + base64(encrypted);
}

async function unseal(config, context, sealed) {
  const [iv, cipher] = sealed.split('.');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(iv), additionalData: encode(context) },
    config.storageKey,
    decode(cipher),
  );
  return new TextDecoder().decode(plain);
}

// RFC 8292. Empty Web Push payload, so no task content leaves the Site.
async function signAuthorization(config, aud, now) {
  const unsigned =
    segment({ typ: 'JWT', alg: 'ES256' }) +
    '.' +
    segment({ aud, exp: now + 7200, sub: config.subject });
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    config.signer,
    encode(unsigned),
  );
  return 'vapid t=' + unsigned + '.' + base64(signature) + ', k=' + config.publicKey;
}

// Apple asks senders to reuse a VAPID JWT for at least one hour. A scheduled
// invocation can land in a fresh isolate, so share the encrypted value in D1.
// The conditional write elects one token even when two ticks overlap.
async function providerAuthorization(db, config, identity, aud, now) {
  if (aud !== 'https://web.push.apple.com') return signAuthorization(config, aud, now);
  const context = (issued) => 'apple:' + identity + ':' + issued;
  const read = () =>
    first(
      db,
      'SELECT apple_issued_at, sealed_apple_auth FROM lifeos_reminder_timer WHERE id=1 AND identity_hash=?',
      [identity],
    );
  let row = await read();
  if (!row) throw fail('NOT_CONFIGURED');
  if (row.apple_issued_at == null || row.apple_issued_at <= now - 3600) {
    const authorization = await signAuthorization(config, aud, now);
    const sealed = await seal(config, context(now), authorization);
    if (
      await run(
        db,
        `UPDATE lifeos_reminder_timer SET apple_issued_at=?,sealed_apple_auth=?
       WHERE id=1 AND identity_hash=? AND (apple_issued_at IS NULL OR apple_issued_at<=?)`,
        [now, sealed, identity, now - 3600],
      )
    )
      return authorization;
    row = await read();
  }
  if (!row?.sealed_apple_auth) throw fail('NOT_CONFIGURED');
  return unseal(config, context(row.apple_issued_at), row.sealed_apple_auth);
}

// A trusted platform timer is the only background entry. Never accept a URL,
// owner or clock from an HTTP/MCP caller. A lost send response is not retried.
export async function dispatchReminders(env, now = seconds(), send = fetch) {
  if (
    env.LIFEOS_ENABLED !== '1' ||
    env.LIFEOS_UI_ENABLED !== '1' ||
    !env.TELEGRAM_OWNER_ID ||
    !['verified-private-dispatch', 'accepted-private-dispatch-risk'].includes(
      env.TELEGRAM_SITES_INGRESS,
    )
  )
    return;
  const config = await pushConfig(env);
  if (!config) return;
  const db = binding(env);
  const { due } = await reminderWindow(db, now);
  const identity = await timerIdentity(env, config);
  await run(
    db,
    `INSERT INTO lifeos_reminder_timer(id,identity_hash,last_tick) VALUES(1,?,?)
     ON CONFLICT(id) DO UPDATE SET identity_hash=excluded.identity_hash,last_tick=excluded.last_tick,
       apple_issued_at=CASE WHEN identity_hash=excluded.identity_hash THEN apple_issued_at END,
       sealed_apple_auth=CASE WHEN identity_hash=excluded.identity_hash THEN sealed_apple_auth END
     WHERE excluded.last_tick>last_tick OR excluded.identity_hash<>identity_hash`,
    [identity, now],
  );
  if (!due) return;
  const devices = await all(
    db,
    'SELECT * FROM lifeos_push_devices WHERE owner_hash=? AND last_due<? LIMIT 16',
    [await ownerHash(env), due],
  );
  const authorizations = new Map();
  const outcomes = await Promise.allSettled(
    devices.map(async (device) => {
      const endpoint = await unseal(config, device.id, device.sealed_endpoint);
      const aud = checkEndpoint(endpoint);
      if (!authorizations.has(aud))
        authorizations.set(aud, providerAuthorization(db, config, identity, aud, now));
      const authorization = await authorizations.get(aud);
      if (
        !(await run(db, 'UPDATE lifeos_push_devices SET last_due=? WHERE id=? AND last_due=?', [
          due,
          device.id,
          device.last_due,
        ]))
      )
        return;
      const response = await send(endpoint, {
        method: 'POST',
        redirect: 'manual',
        headers: { Authorization: authorization, TTL: '900', Urgency: 'high' },
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 410 || response.status === 404)
        await run(db, 'DELETE FROM lifeos_push_devices WHERE id=? AND last_due=?', [
          device.id,
          due,
        ]);
      else if (!response.ok) {
        if (response.status === 429 || response.status >= 500)
          await run(db, 'UPDATE lifeos_push_devices SET last_due=? WHERE id=? AND last_due=?', [
            device.last_due,
            device.id,
            due,
          ]);
        throw fail('OUTCOME_UNKNOWN');
      }
    }),
  );
  if (outcomes.some((result) => result.status === 'rejected'))
    throw Error('Reminder delivery incomplete');
}
