import React, { useState } from 'react';
import { parseTemporalField } from '../model/temporal-draft.mjs';

export function TemporalFieldInput({ kind, reference, onApply }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  function apply() {
    const result = parseTemporalField(value, kind, reference);
    if (result.error) {
      setError(result.error);
      return;
    }
    setValue('');
    setError('');
    onApply(result);
  }
  return (
    <div className="temporal-field-input">
      <label className="quick-add-menu-label">
        {kind === 'deadline' ? 'Deadline from text' : 'Schedule from text'}
        <input
          type="text"
          value={value}
          placeholder={kind === 'deadline' ? 'Friday, 15 Jan…' : 'Tomorrow, Friday 16:30…'}
          maxLength={300}
          onChange={(event) => {
            setValue(event.target.value);
            setError('');
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            apply();
          }}
        />
      </label>
      {value.trim() && (
        <div className="quick-add-choice-row">
          <button type="button" onClick={apply}>
            Apply
          </button>
        </div>
      )}
      {error && (
        <span className="task-editor-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
