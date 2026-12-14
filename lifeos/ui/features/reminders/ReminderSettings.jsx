import React from 'react';
import { Bell } from 'lucide-react';
import styles from './ReminderSettings.module.css';

export function ReminderSettings({ settings }) {
  const { mode, busy, supported, error, ready, toggle, push } = settings;
  const enabled = mode !== 'off';
  const action = enabled ? 'Disable notifications' : 'Enable notifications';
  const hint = !ready
    ? 'Checking availability…'
    : mode === 'push' || (!enabled && push)
      ? 'Set a date and time to get a reminder.'
      : 'Timed reminders work while LifeOS is open.';
  const iOS =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return (
    <section className={styles.settings} aria-label="Notifications">
      {supported ? (
        <button
          type="button"
          aria-label={action}
          aria-pressed={enabled}
          aria-describedby="reminder-status"
          disabled={busy || (!ready && !enabled)}
          onClick={toggle}
        >
          <Bell size={19} aria-hidden="true" />
          <span>
            Notifications
            <span id="reminder-status" role={error ? 'alert' : 'status'}>
              {error || hint}
            </span>
          </span>
          <span className={styles.switchTrack} aria-hidden="true" />
        </button>
      ) : (
        <span role="status">
          {iOS
            ? 'Add LifeOS to your Home Screen and open it there to allow notifications.'
            : 'Notifications are unavailable in this browser.'}
        </span>
      )}
    </section>
  );
}
