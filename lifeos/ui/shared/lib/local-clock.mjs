import { useSyncExternalStore } from 'react';
import { localDate } from '../../config.mjs';

// One timer for the mounted date surfaces, not one interval per task. Check
// the next visible clock boundary exactly; the minute fallback also detects
// local day/time changes. Only changed snapshots trigger a React render.
const listeners = new Map();
let timer, scheduledFor;

function armClock() {
  window.clearTimeout(timer);
  if (!listeners.size) return;
  const now = Date.now();
  let next = now + (60_000 - (now % 60_000)) + 1;
  for (const at of listeners.values()) {
    if (at >= now) next = Math.min(next, at + 1);
  }
  scheduledFor = next;
  timer = window.setTimeout(refreshClock, Math.max(1, next - now));
}

function refreshClock() {
  for (const listener of listeners.keys()) listener();
  armClock();
}

export function subscribeClock(listener, at = NaN) {
  if (!listeners.size) {
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
  }
  listeners.set(listener, at);
  if (listeners.size === 1 || (at >= Date.now() && at + 1 < scheduledFor)) armClock();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
      window.clearTimeout(timer);
    }
  };
}

const currentDay = () => localDate(new Date().toISOString());
const minuteOfDay = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

export function useLocalDay() {
  return useSyncExternalStore(subscribeClock, currentDay, currentDay);
}

export function useMinuteOfDay() {
  return useSyncExternalStore(subscribeClock, minuteOfDay, minuteOfDay);
}
