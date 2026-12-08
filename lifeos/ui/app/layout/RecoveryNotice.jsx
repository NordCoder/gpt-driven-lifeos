import React, { useState } from 'react';
import {
  interruptedMutations,
  acknowledgeInterruptedMutation,
} from '../../shared/api/mutation-markers.mjs';

export function RecoveryNotice({ onActivity }) {
  const [interrupted, setInterrupted] = useState(interruptedMutations);
  if (!interrupted.length) return null;
  return (
    <section className="warning" aria-label="Interrupted changes">
      <p role="status">
        {interrupted.length} change(s) were not confirmed before this tab reloaded. Check Activity
        and the current records before submitting them again. The original form contents are not
        stored after reload, so automatic retry is unavailable.
      </p>
      <button type="button" className="ghost-button" onClick={onActivity}>
        Check Activity
      </button>
      <details>
        <summary>Interrupted request identities</summary>
        {interrupted.map((entry) => (
          <div key={entry.key}>
            <span>
              {entry.operation} · {new Date(entry.at).toLocaleString()}
            </span>
            <small>{entry.id || entry.key}</small>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                if (!window.confirm('Have you checked the record and Activity for this request?'))
                  return;
                if (acknowledgeInterruptedMutation(entry.key))
                  setInterrupted((items) => items.filter((item) => item.key !== entry.key));
              }}
            >
              Mark checked
            </button>
          </div>
        ))}
      </details>
    </section>
  );
}
