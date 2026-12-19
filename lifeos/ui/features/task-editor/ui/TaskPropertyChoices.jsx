import React from 'react';
import { labelColor, taskLabels } from '../../../entities/task/presentation.mjs';

export function TaskStatusField({ prefix, status, onChange, options }) {
  return (
    <label className="quick-add-menu-label">
      Status
      <input
        list={prefix + '-status-options'}
        value={status}
        onChange={(event) => onChange(event.target.value)}
        placeholder="todo"
      />
      <datalist id={prefix + '-status-options'}>
        {options.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
    </label>
  );
}

export function TaskLabelChoices({
  labels,
  options,
  toggle,
  draft,
  onChange,
  onDraftChange,
  onAdd,
}) {
  const selected = new Set(taskLabels(labels));

  function choose(label) {
    if (toggle && selected.has(label)) {
      onChange([...selected].filter((value) => value !== label).join(', '));
    } else {
      onAdd(label);
    }
  }

  return (
    <>
      <label className="quick-add-menu-label">
        Labels
        <input
          value={labels}
          onChange={(event) => onChange(event.target.value)}
          placeholder="work, personal"
        />
      </label>
      <div className="quick-add-chips">
        {options.map((label) => (
          <button
            type="button"
            key={label}
            className={'label-' + labelColor(label)}
            aria-pressed={toggle ? selected.has(label) : undefined}
            onClick={() => choose(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="quick-add-inline-add">
        <input
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent?.isComposing) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              if (draft.trim()) onAdd(draft);
            }
          }}
          placeholder="Add label"
        />
        <button type="button" disabled={!draft.trim()} onClick={() => onAdd(draft)}>
          Add
        </button>
      </div>
    </>
  );
}
