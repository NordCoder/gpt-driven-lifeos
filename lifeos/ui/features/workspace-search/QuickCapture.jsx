import React, { useRef, useState } from 'react';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { Button } from '../../shared/ui/Button.jsx';

export function QuickCapture({ onBack, onSaved, onLock }) {
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(null);

  async function submit(event) {
    event.preventDefault();
    if (saving || !body.trim()) return;
    const args = pending.current || {
      kind: 'Capture',
      title: body.trim().slice(0, 100),
      mutation_key: mutationKey(),
      data: { body: body.trim(), status: 'new' },
    };
    pending.current = args;
    setSaving(true);
    onLock(true);
    try {
      const result = await api('create', args);
      pending.current = null;
      onLock(false);
      onSaved(result.record);
    } catch (caught) {
      const uncertain = isUnknownOutcome(caught);
      if (!uncertain) pending.current = null;
      setUnknown(uncertain);
      setError(
        uncertain
          ? 'Result unknown. Retry sends the same capture.'
          : caught.code || 'Could not save capture',
      );
      onLock(uncertain);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="command-capture" onSubmit={submit}>
      <h2>Quick capture</h2>
      <p className="planning-caption">
        Save a thought, note or link to Inbox without leaving this page.
      </p>
      <textarea
        autoFocus
        aria-label="Capture text"
        placeholder="What is on your mind?"
        rows={5}
        maxLength={12000}
        value={body}
        disabled={saving || unknown}
        onChange={(event) => setBody(event.target.value)}
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="command-footer">
        <Button variant="ghost" disabled={saving || unknown} onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={saving || !body.trim()}>
          {saving ? 'Saving…' : unknown ? 'Retry capture' : 'Save to Inbox'}
        </Button>
      </div>
    </form>
  );
}
