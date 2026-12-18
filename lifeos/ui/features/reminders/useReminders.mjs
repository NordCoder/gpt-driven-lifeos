import { useEffect, useRef, useState } from 'react';
import { api, isUnknownOutcome } from '../../shared/api/client.mjs';
import { listRoute, reminders } from '../../../domain/task-lists.mjs';

const key = 'lifeos.reminders.v1';
const last = key + '.last';

function preference() {
  try {
    return localStorage.getItem(key) || 'off';
  } catch {
    return 'off';
  }
}

async function notificationPermission() {
  // Some secure contexts expose a stale Notification.permission even after
  // requestPermission resolves. Query the current grant where supported.
  if (Notification.permission !== 'granted' && navigator.permissions) {
    try {
      return (await navigator.permissions.query({ name: 'notifications' })).state;
    } catch {
      // WebKit versions without the notifications permission descriptor.
    }
  }
  return Notification.permission;
}

function decodeKey(key) {
  return Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  );
}

function sameApplicationKey(subscription, publicKey) {
  const saved = subscription?.options?.applicationServerKey;
  if (!saved) return true;
  const bytes = new Uint8Array(saved);
  const expected = decodeKey(publicKey);
  return bytes.length === expected.length && bytes.every((byte, i) => byte === expected[i]);
}

let pendingRegistration;
function register() {
  pendingRegistration ??= activateWorker().catch((error) => {
    pendingRegistration = null;
    throw error;
  });
  return pendingRegistration;
}

async function activateWorker() {
  if (!navigator.serviceWorker) return null;
  const registration = await navigator.serviceWorker.register('/lifeos/reminder-worker.js', {
    scope: '/lifeos/',
  });
  if (!registration.active) {
    const worker = registration.installing || registration.waiting;
    if (worker)
      await new Promise((resolve, reject) => {
        const changed = () => {
          if (worker.state === 'activated') resolve();
          else if (worker.state === 'redundant') reject(Error('Unavailable'));
        };
        worker.addEventListener('statechange', changed);
        changed();
      });
  }
  return registration;
}

async function removeSubscription(subscription) {
  const args = { endpoint: subscription.endpoint };
  try {
    await api('reminder_unsubscribe', args);
  } catch (error) {
    if (!isUnknownOutcome(error)) throw error;
    // Do not lose the endpoint needed for a retry unless deletion is confirmed.
    const status = await api('reminder_status', args);
    if (status.registered !== false) throw error;
  }
  await subscription.unsubscribe();
}

async function showLocal(due, isCurrent) {
  const deliver = async () => {
    const registration = await register();
    if (!isCurrent() || preference() !== 'local' || Number(localStorage.getItem(last)) >= due)
      return;
    const options = {
      body: 'A scheduled reminder is due.',
      tag: 'lifeos-reminders',
      renotify: true,
    };
    if (registration?.showNotification) await registration.showNotification('LifeOS', options);
    else {
      const alert = new Notification('LifeOS', options);
      alert.onclick = () => {
        window.focus();
        location.hash = 'reminders';
      };
    }
    localStorage.setItem(last, String(due));
  };
  if (navigator.locks) return navigator.locks.request(key, deliver);
  return deliver();
}

// Local fallback only while this app is running. Wake at the next explicit
// instant and re-read it before notifying, even after sleep or a remote edit.
export function useReminders(active, syncedAt, reminderRevision) {
  const visible = active === listRoute(reminders);
  const supported = typeof Notification !== 'undefined' && window.isSecureContext;
  const [mode, setMode] = useState(preference);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checkError, setCheckError] = useState('');
  const [ready, setReady] = useState(false);
  const [push, setPush] = useState(null);
  const registration = useRef(null);
  const serverClock = useRef(null);
  const refresh = visible ? syncedAt : null;
  const revision = mode === 'local' ? reminderRevision : null;
  useEffect(() => {
    const update = (event) => {
      if (event.key === key || event.key === null) setMode(preference());
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  useEffect(() => {
    if (!supported || busy || (!visible && mode !== 'local')) return;
    if (visible && mode === 'off') setReady(false);
    if (visible && !refresh && mode !== 'local') return;
    let cancelled = false;
    let timer;
    let generation = 0;
    async function check() {
      const current = ++generation;
      clearTimeout(timer);
      let permission;
      try {
        permission = await notificationPermission();
        if (cancelled || current !== generation) return;
        const canPush = visible && navigator.serviceWorker && window.PushManager;
        // A server write may have succeeded before the connection was lost.
        // Reconcile the browser subscription even when no preference survived.
        const existing =
          canPush && permission === 'granted'
            ? await navigator.serviceWorker.getRegistration('/lifeos/')
            : null;
        const subscription =
          existing?.scope === new URL('/lifeos/', location.href).href
            ? await existing.pushManager?.getSubscription()
            : null;
        if (cancelled || current !== generation) return;
        const status = await api(
          'reminder_status',
          subscription ? { endpoint: subscription.endpoint } : {},
        );
        if (cancelled || current !== generation) return;
        if (visible) {
          if (!Number.isSafeInteger(status.now)) throw Error('Missing reminder clock');
          serverClock.current = { seconds: status.now, measuredAt: performance.now() };
          if (canPush && status.publicKey) {
            registration.current = await register();
            if (cancelled || current !== generation) return;
            setPush(registration.current?.pushManager ? status.publicKey : null);
          } else setPush(null);
          if (status.registered && mode !== 'push') {
            setError('');
            setMode('push');
            localStorage.setItem(key, 'push');
            return;
          }
          if (mode === 'push' && !status.registered) throw Error('Subscription unavailable');
          if (mode === 'push' && !status.publicKey) {
            timer = setTimeout(check, 60_000);
            setCheckError(
              'Background delivery is offline. Disable and re-enable notifications for alerts while LifeOS is open.',
            );
            return;
          }
          if (mode === 'push') {
            if (!sameApplicationKey(subscription, status.publicKey))
              throw Error('Application key changed');
            timer = setTimeout(check, 3 * 60_000);
          }
        }
        if (mode !== 'off' && permission !== 'granted') throw Error('Permission required');
        if (mode === 'local') {
          if (status.due) await showLocal(status.due, () => !cancelled && current === generation);
          if (cancelled || current !== generation) return;
          const wait = status.upcoming ? (status.upcoming - status.now) * 1000 : Infinity;
          timer = setTimeout(check, Math.min(wait, 5 * 60_000));
        }
        setReady(true);
        setCheckError('');
      } catch {
        if (cancelled || current !== generation) return;
        setReady(false);
        setPush(null);
        setCheckError(
          permission === 'denied'
            ? 'Allow notifications in your device settings.'
            : mode === 'push'
              ? 'Push unavailable. Disable alerts and enable them again.'
              : 'Could not check reminders. Refresh to try again.',
        );
        timer = setTimeout(check, 60_000);
      }
    }
    // Coalesce a mutation receipt and its immediate view refresh.
    timer = setTimeout(check, 80);
    if (!visible) window.addEventListener('focus', check);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('focus', check);
    };
  }, [visible, refresh, revision, mode, supported, busy]);

  async function toggle() {
    if (busy || (mode === 'off' && !ready)) return;
    setBusy(true);
    setError('');
    try {
      if (mode !== 'off') {
        if (mode === 'push') {
          const reg = registration.current || (await register());
          const subscription = await reg?.pushManager.getSubscription();
          if (subscription) await removeSubscription(subscription);
        }
        localStorage.removeItem(key);
        setReady(false);
        setCheckError('');
        setMode('off');
      } else {
        let next = 'local';
        const reg = registration.current;
        if (push && reg?.pushManager) {
          // Start subscribe directly inside the tap for iOS user activation.
          const applicationServerKey = decodeKey(push);
          const subscription = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey,
          });
          const result = await api('reminder_subscribe', { endpoint: subscription.endpoint });
          if (!result.registered) throw Error();
          next = 'push';
        } else {
          const permission = await Notification.requestPermission();
          if (permission !== 'granted') {
            setError('Allow notifications in your device settings.');
            return;
          }
          await register();
          // Due times come from D1. A fast device clock must not suppress alerts.
          const { seconds, measuredAt } = serverClock.current;
          const elapsed = Math.floor((performance.now() - measuredAt) / 1000);
          localStorage.setItem(last, String(seconds + elapsed));
        }
        localStorage.setItem(key, next);
        setMode(next);
      }
    } catch {
      setError('Could not confirm notification settings. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return { mode, busy, error: error || checkError, ready, supported, toggle, push };
}
