import React from 'react';

export function TemporalFieldInput({ kind, value, onChange, onApply }) {
  return (
    <div className="temporal-field-input">
      <label className="quick-add-menu-label">
        {kind === 'deadline' ? 'Deadline from text' : 'Schedule from text'}
        <input
          type="text"
          value={value}
          placeholder={
            kind === 'deadline' ? 'Friday, 15 Jan…' : 'Tomorrow, every Fri, каждое вс…'
          }
          maxLength={300}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            onApply();
          }}
        />
      </label>
      {value.trim() && (
        <div className="quick-add-choice-row">
          <button type="button" onClick={onApply}>
            Apply
          </button>
        </div>
      )}
    </div>
  );
}
