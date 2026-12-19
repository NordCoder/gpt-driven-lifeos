import React, { useId, useRef, useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { CompactFormSurface } from '../../shared/ui/CompactFormSurface.jsx';

// Keep the captured destination and original mutation key even if history
// navigation or a background refresh changes the current workspace.
export function SectionCreateForm({ request, change, onClose }) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(null);
  const returnFocus = useRef(request.invoker);
  const inputId = useId();
  const close = () => {
    if (!operation.current) onClose();
  };
  const save = async (event) => {
    event.preventDefault();
    if (!title.trim() || operation.current?.saving) return;
    const options = operation.current?.options || {
      title: title.trim(),
      scope: request.scope,
      position: request.position,
      mutation_key: mutationKey(),
    };
    operation.current = { options, saving: true };
    setSaving(true);
    setError('');
    try {
      await change('create', options);
      operation.current = null;
      onClose();
    } catch (caught) {
      const unknown = isUnknownOutcome(caught);
      operation.current = unknown ? { options, saving: false } : null;
      setUncertain(unknown);
      setError(
        unknown
          ? 'Result unknown. Retry sends the same request.'
          : caught.code || caught.message || 'Could not save section',
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <CompactFormSurface
      title="Create section"
      blocked={saving || uncertain}
      onClose={close}
      returnFocus={returnFocus}
      modal
    >
      <form
        className="section-form"
        aria-label="Create section"
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.nativeEvent?.isComposing) event.preventDefault();
        }}
      >
        <label className="sr-only" htmlFor={inputId}>
          Section name
        </label>
        <input
          id={inputId}
          autoFocus
          maxLength={100}
          value={title}
          disabled={saving || uncertain}
          placeholder="Section name"
          onChange={(event) => setTitle(event.target.value)}
        />
        <button
          className="add"
          type="submit"
          aria-busy={saving || undefined}
          disabled={saving || !title.trim()}
        >
          <BusyContent busy={saving}>{uncertain ? 'Retry request' : 'Save'}</BusyContent>
        </button>
        <button className="cancel" type="button" disabled={saving || uncertain} onClick={close}>
          Cancel
        </button>
        {error && (
          <p className="form-error section-form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </CompactFormSurface>
  );
}
