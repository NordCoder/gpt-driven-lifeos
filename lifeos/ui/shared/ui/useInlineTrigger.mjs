import { useLayoutEffect, useRef } from 'react';

// An inline form replaces its trigger in the DOM. Restore focus to the new
// button on close, unless the user has already moved on during a save.
export function useInlineTrigger(open, pending = false) {
  const trigger = useRef(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    // A saving task can be projected as a disabled row before its receipt.
    if (!open && pending) return;
    if (wasOpen.current && !open && document.activeElement === document.body) {
      trigger.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, pending]);
  return trigger;
}
