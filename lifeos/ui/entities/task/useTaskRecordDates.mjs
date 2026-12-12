import { useCallback, useSyncExternalStore } from 'react';
import { localDate } from '../../config.mjs';
import { taskRecordDates } from './presentation.mjs';
import { isOpenTask } from './status.mjs';

// One timer for the mounted date surfaces, not one interval per task. Check
// the next visible clock boundary exactly; the minute fallback also detects
// local day/time changes. Only changed snapshots trigger a React render.
const listeners = new Map();
let timer;

function armClock() {
  window.clearTimeout(timer);
  if (!listeners.size) return;
  const now = Date.now();
  let next = now + (60_000 - (now % 60_000)) + 1;
  for (const at of listeners.values()) {
    if (at >= now) next = Math.min(next, at + 1);
  }
  timer = window.setTimeout(refreshClock, Math.max(1, next - now));
}

function refreshClock() {
  for (const listener of listeners.keys()) listener();
  armClock();
}

function subscribeClock(listener, at) {
  if (!listeners.size) {
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
  }
  listeners.set(listener, at);
  armClock();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
    }
    armClock();
  };
}

export function useTaskRecordDates(record) {
  const data = record?.data;
  const hasDates = Boolean(data?.scheduled_at || data?.due_date);
  const at =
    record && isOpenTask(record) && data?.scheduled_has_time === true
      ? Date.parse(data.scheduled_at)
      : NaN;
  const subscribe = useCallback(
    (listener) => (hasDates ? subscribeClock(listener, at) : () => {}),
    [hasDates, at],
  );
  const snapshot = () => {
    if (!hasDates) return '';
    const now = new Date();
    return localDate(now.toISOString()) + ':' + (at < +now);
  };
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return record ? taskRecordDates(record) : [];
}
